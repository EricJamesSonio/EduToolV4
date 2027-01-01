import fs from "fs";
import path from "path";

export type Role = "admin" | "educator" | "student";

export interface Account {
  role: Role;
  name: string;
  email: string;
  password: string;
  owner: string;
}

export interface Registry {
  active: string;
  fresh: boolean;
  accounts: Account[];
}

const file = path.join(__dirname, ".data", "accounts.json");

export function read(): Registry {
  if (!fs.existsSync(file)) return { active: "", fresh: false, accounts: [] };
  return JSON.parse(fs.readFileSync(file, "utf8")) as Registry;
}

export function write(registry: Registry): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(registry, null, 2));
}

export function save(account: Account): void {
  const registry = read();
  const old = registry.accounts.find((a) => a.email === account.email);
  const password = account.password || old?.password || "";
  registry.accounts = registry.accounts.filter((a) => a.email !== account.email);
  registry.accounts.push({ ...account, password });
  write(registry);
}

export function activeAdmin(): Account {
  const registry = read();
  const admin = registry.accounts.find((a) => a.email === registry.active);
  if (!admin) throw new Error("No active test admin. Run step A01 first.");
  return admin;
}