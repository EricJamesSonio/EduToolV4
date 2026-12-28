import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { forwardRef, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { MeetingRepository } from './meeting.repository';
import { DatabaseService } from '@/core/database/database.provider';
import { GroupyGateway } from '../groupy/groupy.gateway';
import { AuditLogService } from '../audit-log/audit-log.service';
import {
  SOCKET_CONNECT_LIMIT,
  SocketRateLimiter,
  type SocketRateLimitOptions,
} from '@/commons/utils/socket-rate-limiter.util';
import {
  isAllowedOrigin,
  websocketCorsOptions,
} from '@/commons/utils/cors.util';
import {
  isSignalingPayloadTooLarge,
  MeetingChatSendDto,
  MeetingPresentationStartDto,
  MeetingReactionDto,
  MeetingSlideChangeDto,
  WebrtcTargetDto,
} from './dto/meeting-socket.dto';

// Phase 2 (realtime safety): per-socket token buckets. Chat mirrors ~1/s with
// burst 2; reaction mirrors the client limiter (3 per 5s) server-side so raw
// socket emits can't bypass it; signaling allows ICE trickle bursts.
export const MEETING_SOCKET_LIMITS: Record<string, SocketRateLimitOptions> = {
  chat: { capacity: 2, refillMs: 2_000 },
  reaction: { capacity: 3, refillMs: 5_000 },
  hand: { capacity: 2, refillMs: 4_000 },
  slide: { capacity: 10, refillMs: 2_000 },
  presentation: { capacity: 4, refillMs: 5_000 },
  screen: { capacity: 4, refillMs: 5_000 },
  signaling: { capacity: 40, refillMs: 10_000 },
};

// How long an emptied ephemeral (Groupy) meeting survives before it is
// hard-deleted, so a page refresh or brief reconnect does not destroy it.
const EPHEMERAL_CLEANUP_GRACE_MS = 30_000;

// How long a started (non-ephemeral) meeting may stay empty before the server
// ends it on the educator's behalf.
export const EMPTY_ROOM_AUTO_END_MS = 2 * 60 * 1000;

// ── Types ─────────────────────────────────────────────────────────────────────

interface AuthPayload {
  sub: string;
  org_id: string | null;
  role: string;
  email: string;
}

interface RoomParticipant {
  socketId: string;
  userId: string;
  orgId: string;
  role: string;
  name: string;
  handRaised: boolean;
  joinedAt: Date;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  message: string;
  createdAt: string;
}

interface AutoEndEntry {
  timer: ReturnType<typeof setTimeout>;
  endsAt: number;
}

type MeetingRecord = NonNullable<
  Awaited<ReturnType<MeetingRepository['findById']>>
>;

// ── In-memory room state ───────────────────────────────────────────────────────

class RoomState {
  participants = new Map<string, RoomParticipant>(); // socketId → participant
  chatHistory: ChatMessage[] = [];
  currentSlide = 0; // lesson presentation sync
  isPresenting = false;
  presentationId?: string;
  // Students already announced in the class chat for this meeting session.
  // Guards against re-announcing on socket reconnect / page refresh.
  announcedJoins = new Set<string>();

  // One entry per user: the same account connected through two sockets
  // (refresh, reconnect, second tab) must not appear twice.
  getParticipantList() {
    const byUser = new Map<
      string,
      {
        userId: string;
        name: string;
        role: string;
        handRaised: boolean;
        joinedAt: Date;
      }
    >();

    for (const p of this.participants.values()) {
      const existing = byUser.get(p.userId);
      if (existing) {
        existing.handRaised = existing.handRaised || p.handRaised;
        continue;
      }
      byUser.set(p.userId, {
        userId: p.userId,
        name: p.name,
        role: p.role,
        handRaised: p.handRaised,
        joinedAt: p.joinedAt,
      });
    }

    return Array.from(byUser.values());
  }
}

// ── Gateway ───────────────────────────────────────────────────────────────────

// The gateway's own SocketRateLimiter already governs message bursts.
// ThrottlerGuard is HTTP-oriented (it reads context.switchToHttp()), so it
// must not be applied to socket handlers — hence the class-level skip.
@SkipThrottle({ default: true })
@WebSocketGateway({
  namespace: 'meeting',
  cors: websocketCorsOptions(),
})
export class MeetingGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit
{
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(MeetingGateway.name);

  // meetingId → RoomState
  private rooms = new Map<string, RoomState>();

  // meetingId → pending cleanup timer for an emptied ephemeral meeting
  private emptyRoomTimers = new Map<string, ReturnType<typeof setTimeout>>();

  // meetingId → pending auto-end timer for a started meeting with nobody inside
  private autoEndTimers = new Map<string, AutoEndEntry>();

  // Phase 2: shared token-bucket limiter (one instance per gateway).
  private readonly rateLimiter = new SocketRateLimiter();

  /**
   * Returns true when the socket is throttled (caller must drop the event).
   * Notifies the sender so burst clients get feedback instead of silence.
   */
  private hitRateLimit(client: Socket, bucket: string): boolean {
    const allowed = this.rateLimiter.checkLimit(
      client.id,
      bucket,
      MEETING_SOCKET_LIMITS[bucket],
    );
    if (!allowed) client.emit('rate_limited', { event: bucket });
    return !allowed;
  }

  /** class-validator check for inbound socket payloads (no ValidationPipe on WS). */
  private isValidDto<T extends object>(
    cls: new () => T,
    data: unknown,
  ): data is T {
    if (typeof data !== 'object' || data === null) return false;
    return (
      validateSync(plainToInstance(cls, data), { whitelist: true }).length ===
      0
    );
  }

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly meetingRepo: MeetingRepository,
    private readonly db: DatabaseService,
    @Inject(forwardRef(() => GroupyGateway))
    private readonly groupyGateway: GroupyGateway,
    private readonly auditLog: AuditLogService,
  ) {}

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  // Rooms live in memory, so after a restart every started meeting is empty.
  // Give each one the same countdown a freshly emptied room gets.
  async onModuleInit() {
    try {
      const startedMeetings = await this.meetingRepo.findActiveNonEphemeral();
      for (const meeting of startedMeetings) {
        if (!this.rooms.has(meeting.id)) {
          this.scheduleAutoEnd(meeting.id, meeting.org_id);
        }
      }
    } catch (err) {
      this.logger.error(`auto-end recovery sweep failed: ${err}`);
    }
  }

  // ── Connection ────────────────────────────────────────────────────────────

  async handleConnection(client: Socket) {
    try {
      if (!isAllowedOrigin(client.handshake?.headers?.origin)) {
        return this.kick(client, 'Origin not allowed');
      }

      const token =
        (client.handshake.auth?.token as string) ??
        (client.handshake.headers?.authorization as string)?.replace(
          'Bearer ',
          '',
        );

      if (!token) return this.kick(client, 'Missing token');

      const payload = this.verifyToken(token);
      if (!payload) return this.kick(client, 'Invalid token');
      if (!payload.org_id) return this.kick(client, 'Missing org');

      const orgId = payload.org_id;

      const meetingId = client.handshake.query?.meetingId as string;
      if (!meetingId) return this.kick(client, 'Missing meetingId');

      // Phase 2: reconnect-storm guard (thundering-herd after server restart).
      if (
        !this.rateLimiter.checkLimit(
          payload.sub,
          'meeting:connect',
          SOCKET_CONNECT_LIMIT,
        )
      ) {
        return this.kick(client, 'Reconnecting too often - retry in a minute');
      }

      const meeting = await this.meetingRepo.findById(meetingId, orgId);
      if (!meeting) return this.kick(client, 'Meeting not found');
      if (meeting.status === 'ended')
        return this.kick(client, 'Meeting has ended');

      // Admins observe by default and only become participants on request.
      const isAdminJoin =
        payload.role === 'admin' &&
        client.handshake.query?.adminMode === 'join';

      if (payload.role === 'admin' && !isAdminJoin) {
        await this.attachObserver(client, meetingId, orgId, payload);
        return;
      }

      if (isAdminJoin && meeting.status !== 'active') {
        return this.kick(client, 'Meeting is not live');
      }

      const isEducator =
        payload.role === 'educator' && meeting.educator_id === payload.sub;

      // The invite check, display name and chat history are independent, so
      // they run together instead of one after another.
      const [invited, account, rows] = await Promise.all([
        payload.role === 'student'
          ? this.meetingRepo.isStudentInvited(meetingId, payload.sub)
          : Promise.resolve(false),
        this.db.account.findFirst({
          where: { id: payload.sub },
          include: { profile: true },
        }),
        this.db.meetingChatMessage.findMany({
          where: { meeting_id: meetingId, org_id: orgId },
          orderBy: { created_at: 'desc' },
          take: 50,
        }),
      ]);

      if (!isEducator && !invited && !isAdminJoin) {
        return this.kick(client, 'Not authorized for this meeting');
      }

      // The client may have gone away while the lookups were running.
      if (!client.connected) return;

      // Someone is (re)joining, so pending empty-room timers must not fire.
      this.cancelEphemeralCleanup(meetingId);
      this.cancelAutoEnd(meetingId);

      const name = account?.profile?.full_name ?? payload.email ?? 'Unknown';

      // Store auth on socket
      client.data.auth = payload;
      client.data.meetingId = meetingId;
      client.data.name = name;

      // Join socket.io room
      await client.join(meetingId);

      // Update in-memory state
      if (!this.rooms.has(meetingId))
        this.rooms.set(meetingId, new RoomState());
      const room = this.rooms.get(meetingId)!;
      room.participants.set(client.id, {
        socketId: client.id,
        userId: payload.sub,
        orgId,
        role: payload.role,
        name,
        handRaised: false,
        joinedAt: new Date(),
      });

      const chatHistory: ChatMessage[] = rows.reverse().map((r) => ({
        id: r.id,
        senderId: r.sender_id,
        senderName: r.sender_name,
        message: r.message,
        createdAt: r.created_at.toISOString(),
      }));

      // Send room state first so the client can start emitting right away.
      client.emit('room:state', {
        participants: room.getParticipantList(),
        chatHistory,
        currentSlide: room.currentSlide,
        isPresenting: room.isPresenting,
        presentationId: room.presentationId,
        selfUserId: payload.sub,
      });

      // Notify others (broadcast excludes the joiner, who already got room:state)
      client.broadcast.to(meetingId).emit('room:participant_joined', {
        userId: payload.sub,
        name,
        role: payload.role,
        participants: room.getParticipantList(),
      });

      this.logger.log(`[${meetingId}] ${name} (${payload.role}) connected`);

      // Slow, non-essential work never delays the join.
      void this.runPostJoinTasks(meeting, payload, name, room);
    } catch (err) {
      this.logger.error('handleConnection error', err);
      this.kick(client, 'Internal error');
    }
  }

  private async runPostJoinTasks(
    meeting: MeetingRecord,
    payload: AuthPayload,
    name: string,
    room: RoomState,
  ) {
    const meetingId = meeting.id;

    // Lifecycle: a created meeting becomes "active" once someone joins.
    if (meeting.status === 'scheduled') {
      try {
        await this.meetingRepo.updateStatus(meetingId, 'active');
      } catch (err) {
        this.logger.error(`[${meetingId}] failed to mark active: ${err}`);
      }
    }

    // Groupy (ephemeral) meetings: announce the student in the class chat so
    // everyone sees "[name] joined". Best-effort, never breaks the join.
    if (
      payload.role === 'student' &&
      meeting.is_ephemeral &&
      payload.org_id &&
      !room.announcedJoins.has(payload.sub)
    ) {
      room.announcedJoins.add(payload.sub);
      try {
        await this.groupyGateway.announceMemberJoined(
          meeting.class_id,
          payload.org_id,
          payload.sub,
          name,
        );
      } catch (err) {
        this.logger.error(
          `[${meetingId}] failed to announce join for ${name}: ${err}`,
        );
      }
    }
  }

  async handleDisconnect(client: Socket) {
    // Phase 2: drop dead-socket buckets so disconnect storms don't pin memory.
    this.rateLimiter.clearSocket(client.id);

    const meetingId = client.data?.meetingId;
    if (!meetingId) return;

    const room = this.rooms.get(meetingId);
    if (!room) return;

    const participant = room.participants.get(client.id);
    room.participants.delete(client.id);

    if (participant) {
      client.broadcast.to(meetingId).emit('room:participant_left', {
        userId: participant.userId,
        name: participant.name,
        participants: room.getParticipantList(),
      });
      this.logger.log(`[${meetingId}] ${participant.name} disconnected`);
    }

    // Clean up empty rooms
    if (room.participants.size === 0) {
      this.rooms.delete(meetingId);

      // Ephemeral (Groupy) meetings are discarded once everyone leaves, after
      // a short grace window so a refresh or reconnect can still rejoin.
      // Regular meetings get the empty-room auto-end countdown instead.
      const auth = client.data?.auth as AuthPayload | undefined;
      if (auth?.org_id) {
        this.scheduleEphemeralCleanup(meetingId, auth.org_id);
        this.scheduleAutoEnd(meetingId, auth.org_id);
      }
    }
  }

  // ── Empty-room cleanup ────────────────────────────────────────────────────

  private scheduleEphemeralCleanup(meetingId: string, orgId: string) {
    this.cancelEphemeralCleanup(meetingId);

    const timer = setTimeout(() => {
      this.emptyRoomTimers.delete(meetingId);
      void this.cleanupEphemeralMeeting(meetingId, orgId);
    }, EPHEMERAL_CLEANUP_GRACE_MS);

    timer.unref?.();
    this.emptyRoomTimers.set(meetingId, timer);
  }

  private cancelEphemeralCleanup(meetingId: string) {
    const timer = this.emptyRoomTimers.get(meetingId);
    if (!timer) return;
    clearTimeout(timer);
    this.emptyRoomTimers.delete(meetingId);
  }

  private async cleanupEphemeralMeeting(meetingId: string, orgId: string) {
    // Someone rejoined during the grace window.
    if (this.rooms.has(meetingId)) return;

    try {
      const meeting = await this.meetingRepo.findById(meetingId, orgId);
      if (meeting?.is_ephemeral) {
        await this.meetingRepo.hardDelete(meetingId);
      }
    } catch (err) {
      this.logger.error(`[${meetingId}] ephemeral cleanup failed: ${err}`);
    }
  }

  // ── Empty-room auto-end ───────────────────────────────────────────────────

  private scheduleAutoEnd(meetingId: string, orgId: string) {
    this.cancelAutoEnd(meetingId);

    const timer = setTimeout(() => {
      this.autoEndTimers.delete(meetingId);
      void this.autoEndEmptyMeeting(meetingId, orgId);
    }, EMPTY_ROOM_AUTO_END_MS);

    timer.unref?.();
    this.autoEndTimers.set(meetingId, {
      timer,
      endsAt: Date.now() + EMPTY_ROOM_AUTO_END_MS,
    });
  }

  private cancelAutoEnd(meetingId: string) {
    const entry = this.autoEndTimers.get(meetingId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.autoEndTimers.delete(meetingId);
  }

  /** Stops a pending auto-end (used when the educator ends or deletes the meeting). */
  clearAutoEnd(meetingId: string) {
    this.cancelAutoEnd(meetingId);
  }

  /** Whole seconds left on the empty-room countdown, or null when none is running. */
  getAutoEndInSeconds(meetingId: string): number | null {
    const entry = this.autoEndTimers.get(meetingId);
    if (!entry) return null;
    return Math.max(0, Math.ceil((entry.endsAt - Date.now()) / 1000));
  }
/** Participants currently inside a room (admin live view). */
  getParticipants(meetingId: string) {
    return this.rooms.get(meetingId)?.getParticipantList() ?? [];
  }

  /**
   * Silent admin observer: joins the socket room to receive room events, but
   * is never registered as a participant and never sets meetingId on the
   * socket, so every inbound handler ignores it.
   */
  private async attachObserver(
    client: Socket,
    meetingId: string,
    orgId: string,
    payload: AuthPayload,
  ) {
    const rows = await this.db.meetingChatMessage.findMany({
      where: { meeting_id: meetingId, org_id: orgId },
      orderBy: { created_at: 'desc' },
      take: 50,
    });

    if (!client.connected) return;

    client.data.observer = true;
    await client.join(meetingId);

    const room = this.rooms.get(meetingId);
    const chatHistory: ChatMessage[] = rows.reverse().map((r) => ({
      id: r.id,
      senderId: r.sender_id,
      senderName: r.sender_name,
      message: r.message,
      createdAt: r.created_at.toISOString(),
    }));

    client.emit('room:state', {
      participants: room?.getParticipantList() ?? [],
      chatHistory,
      currentSlide: room?.currentSlide ?? 0,
      isPresenting: room?.isPresenting ?? false,
      presentationId: room?.presentationId,
      selfUserId: payload.sub,
    });

    this.logger.log(`[${meetingId}] admin ${payload.sub} observing`);
  }


  private async autoEndEmptyMeeting(meetingId: string, orgId: string) {
    // Someone rejoined while the timer was firing.
    if (this.rooms.has(meetingId)) return;

    try {
      const meeting = await this.meetingRepo.findById(meetingId, orgId);
      if (!meeting) return;
      if (meeting.is_ephemeral) return;
      if (meeting.status !== 'active') return;
      if (this.rooms.has(meetingId)) return;

      await this.meetingRepo.updateStatus(meetingId, 'ended');

      await this.auditLog.logActivityEvent({
        orgId,
        actorId: meeting.educator_id,
        action: 'meeting_ended',
        entityType: 'class',
        entityId: meeting.class_id,
        metadata: {
          meetingId,
          autoEnded: true,
          reason: 'empty_room_timeout',
        },
      });

      this.server
        .to(meetingId)
        .emit('meeting:ended', { meetingId });

      this.logger.log(
        `[${meetingId}] auto-ended after ${EMPTY_ROOM_AUTO_END_MS / 1000}s with no participants`,
      );
    } catch (err) {
      this.logger.error(`[${meetingId}] auto-end failed: ${err}`);
    }
  }

  // ── Chat ──────────────────────────────────────────────────────────────────

  @SubscribeMessage('chat:send')
  async handleChatSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { message: string },
  ) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth || !auth.org_id) return;

    // Phase 2: burst guard first (cheapest), then shared length validation.
    if (this.hitRateLimit(client, 'chat')) return;
    if (!this.isValidDto(MeetingChatSendDto, data)) return;

    const text = data.message.trim();
    if (!text) return;

    try {
      // Persist to DB
      const saved = await this.db.meetingChatMessage.create({
        data: {
          org_id: auth.org_id,
          meeting_id: meetingId,
          sender_id: auth.sub,
          sender_name: client.data.name,
          message: text,
        },
      });

      const msg: ChatMessage = {
        id: saved.id,
        senderId: auth.sub,
        senderName: client.data.name,
        message: text,
        createdAt: saved.created_at.toISOString(),
      };

      // Cache in room state
      const room = this.rooms.get(meetingId);
      if (room) room.chatHistory.push(msg);

      // Broadcast to everyone including the sender; the client drops its
      // optimistic copy once the server copy arrives.
      this.server.to(meetingId).emit('chat:message', msg);
    } catch (err) {
      this.logger.error(`[${meetingId}] failed to save chat message: ${err}`);
      client.emit('chat:error', { message: 'Message could not be sent.' });
    }
  }

  // ── Raise hand ────────────────────────────────────────────────────────────

  @SubscribeMessage('hand:raise')
  handleRaiseHand(@ConnectedSocket() client: Socket) {
    this.setHandState(client, true);
  }

  @SubscribeMessage('hand:lower')
  handleLowerHand(@ConnectedSocket() client: Socket) {
    this.setHandState(client, false);
  }

  private setHandState(client: Socket, raised: boolean) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth) return;

    // Only students raise hands; the educator runs the room.
    if (auth.role !== 'student') return;

    // Phase 2: hand toggles fan out the full participant list — throttle them.
    if (this.hitRateLimit(client, 'hand')) return;

    const room = this.rooms.get(meetingId);
    const participant = room?.participants.get(client.id);
    if (!participant) return;

    participant.handRaised = raised;

    // Sent to everyone including the sender, so the student also sees their
    // own raised hand ("You") and their own entry in the people list.
    this.server.to(meetingId).emit('hand:update', {
      userId: auth.sub,
      name: client.data.name,
      handRaised: raised,
      participants: room!.getParticipantList(),
    });
  }

  // ── Reactions ─────────────────────────────────────────────────────────────

  @SubscribeMessage('reaction:send')
  handleReaction(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { emoji: string },
  ) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth) return;

    // Phase 2: server-enforced mirror of the client 3-per-5s limiter +
    // allowlist validation via the shared schema (no inline list).
    if (this.hitRateLimit(client, 'reaction')) return;
    if (!this.isValidDto(MeetingReactionDto, data)) return;
    const emoji = data.emoji;

    // One shared id for every client, so the reaction lands in the same lane
    // for everyone. Sent to the sender too.
    const id = `${auth.sub}-${Date.now()}-${Math.random()}`;

    this.server.to(meetingId).emit('reaction:received', {
      id,
      userId: auth.sub,
      name: client.data.name,
      emoji,
    });
  }

  // ── WebRTC signaling ──────────────────────────────────────────────────────
  // Peer-to-peer signaling relay. Each client sends offer/answer/ICE
  // addressed to a specific targetUserId. The gateway looks up that user's
  // current socket and forwards the payload directly.

  @SubscribeMessage('webrtc:offer')
  handleOffer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: { targetUserId: string; offer: RTCSessionDescriptionInit },
  ) {
    // Phase 2: throttle trickle bursts + cap SDP bytes before relaying verbatim.
    if (this.hitRateLimit(client, 'signaling')) return;
    if (!this.isValidDto(WebrtcTargetDto, data)) return;
    if (isSignalingPayloadTooLarge(data.offer)) return;
    this.relayToUser(client, data.targetUserId, 'webrtc:offer', {
      fromUserId: client.data.auth?.sub,
      offer: data.offer,
    });
  }

  @SubscribeMessage('webrtc:answer')
  handleAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: { targetUserId: string; answer: RTCSessionDescriptionInit },
  ) {
    if (this.hitRateLimit(client, 'signaling')) return;
    if (!this.isValidDto(WebrtcTargetDto, data)) return;
    if (isSignalingPayloadTooLarge(data.answer)) return;
    this.relayToUser(client, data.targetUserId, 'webrtc:answer', {
      fromUserId: client.data.auth?.sub,
      answer: data.answer,
    });
  }

  @SubscribeMessage('webrtc:ice')
  handleIce(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    data: { targetUserId: string; candidate: RTCIceCandidateInit },
  ) {
    if (this.hitRateLimit(client, 'signaling')) return;
    if (!this.isValidDto(WebrtcTargetDto, data)) return;
    if (isSignalingPayloadTooLarge(data.candidate)) return;
    this.relayToUser(client, data.targetUserId, 'webrtc:ice', {
      fromUserId: client.data.auth?.sub,
      candidate: data.candidate,
    });
  }

  // ── Lesson presentation sync ──────────────────────────────────────────────
  // Only the educator can control the slide. Students receive sync events.

  @SubscribeMessage('lesson:slide_change')
  handleSlideChange(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { slide: number },
  ) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth) return;
    if (auth.role !== 'educator') return; // students cannot control slides

    // Phase 2: shared int/range validation (rejects NaN, negative, huge).
    if (this.hitRateLimit(client, 'slide')) return;
    if (!this.isValidDto(MeetingSlideChangeDto, data)) return;

    const room = this.rooms.get(meetingId);
    if (!room) return;

    room.currentSlide = data.slide;
    client.broadcast.to(meetingId).emit('lesson:slide_sync', {
      slide: data.slide,
      controlledBy: auth.sub,
    });
  }

  @SubscribeMessage('lesson:presentation_start')
  handlePresentationStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data?: { presentationId?: string },
  ) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || auth?.role !== 'educator') return;

    // Phase 2: throttle presentation toggles + bound optional presentationId.
    if (this.hitRateLimit(client, 'presentation')) return;
    if (
      data !== undefined &&
      !this.isValidDto(MeetingPresentationStartDto, data)
    )
      return;

    const room = this.rooms.get(meetingId);
    if (!room) return;

    room.isPresenting = true;
    room.presentationId = data?.presentationId ?? room.presentationId;
    client.broadcast.to(meetingId).emit('lesson:presentation_started', {
      educatorId: auth.sub,
      currentSlide: room.currentSlide,
      presentationId: room.presentationId,
    });
  }

  @SubscribeMessage('lesson:presentation_stop')
  handlePresentationStop(@ConnectedSocket() client: Socket) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || auth?.role !== 'educator') return;

    const room = this.rooms.get(meetingId);
    if (!room) return;

    room.isPresenting = false;
    room.presentationId = undefined;
    client.broadcast.to(meetingId).emit('lesson:presentation_stopped', {
      educatorId: auth.sub,
    });
  }

  // ── Screen share signaling ────────────────────────────────────────────────
  // Screen share is handled via WebRTC (same offer/answer/ICE flow above).
  // These events just broadcast awareness that someone started/stopped sharing.

  @SubscribeMessage('screen:share_started')
  handleScreenShareStart(@ConnectedSocket() client: Socket) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth) return;

    // Phase 2: throttle share-toggle awareness broadcasts.
    if (this.hitRateLimit(client, 'screen')) return;

    client.broadcast.to(meetingId).emit('screen:sharing', {
      userId: auth.sub,
      name: client.data.name,
      sharing: true,
    });
  }

  @SubscribeMessage('screen:share_stopped')
  handleScreenShareStop(@ConnectedSocket() client: Socket) {
    const meetingId = client.data?.meetingId;
    const auth: AuthPayload = client.data?.auth;
    if (!meetingId || !auth) return;

    if (this.hitRateLimit(client, 'screen')) return;

    client.broadcast.to(meetingId).emit('screen:sharing', {
      userId: auth.sub,
      name: client.data.name,
      sharing: false,
    });
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private verifyToken(token: string): AuthPayload | null {
    try {
      return this.jwtService.verify<AuthPayload>(token, {
        secret: this.config.get<string>('JWT_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      return null;
    }
  }

  private kick(client: Socket, reason: string) {
    client.emit('error', { message: reason });
    client.disconnect(true);
  }

  private relayToUser(
    sender: Socket,
    targetUserId: string,
    event: string,
    payload: object,
  ) {
    const meetingId = sender.data?.meetingId;
    if (!meetingId) return;

    const room = this.rooms.get(meetingId);
    if (!room) return;

    // Find the target's socketId
    for (const [socketId, p] of room.participants.entries()) {
      if (p.userId === targetUserId) {
        this.server.to(socketId).emit(event, payload);
        return;
      }
    }
  }
}