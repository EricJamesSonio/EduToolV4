export const DEFAULT_DAYS_IN = 66;
export const MIN_DAYS_IN = 60;
export const MAX_DAYS_IN = 120;
export const SCHOOL_YEAR_LENGTH_DAYS = 280;
export const SCHOOL_YEAR_SUFFIX = 'Extended';

export const EXTENDED_SCHEME_NAME = 'College Extended Scheme';

export interface ExtendedComponent {
  name: string;
  type: string;
  weight: number;
  maxScore: number | null;
}

export const EXTENDED_COMPONENTS: ExtendedComponent[] = [
  { name: 'Quizzes', type: 'quiz', weight: 20, maxScore: null },
  { name: 'Activities', type: 'activity', weight: 15, maxScore: null },
  { name: 'Projects', type: 'project', weight: 15, maxScore: null },
  { name: 'Exams', type: 'exam', weight: 30, maxScore: null },
  { name: 'Participation', type: 'participation', weight: 10, maxScore: 100 },
  { name: 'Behavior', type: 'behavior', weight: 5, maxScore: 100 },
  { name: 'Attendance', type: 'attendance', weight: 5, maxScore: 100 },
];

export type GlossaryEntry = [term: string, meaning: string];

export const FALLBACK_GLOSSARY: GlossaryEntry[] = [
  ['Course Orientation', 'the overview of goals, requirements and grading of a course'],
  ['Learning Outcome', 'a statement of what a student should be able to do'],
  ['Concept Map', 'a diagram that shows how ideas are connected'],
  ['Case Study', 'a close analysis of one real or realistic situation'],
  ['Reflection', 'careful thinking about what was learned and why it matters'],
  ['Rubric', 'a scoring guide that lists criteria and performance levels'],
];

export const GLOSSARY: Record<string, GlossaryEntry[]> = {
  'COMP 1': [
    ['Hardware', 'the physical parts of a computer system'],
    ['Software', 'the programs that tell a computer what to do'],
    ['Operating System', 'software that manages hardware and runs applications'],
    ['Binary Number', 'a value written using only zeros and ones'],
    ['Network', 'a group of connected devices that share data'],
    ['Algorithm', 'a finite sequence of steps that solves a problem'],
  ],
  'PROG 1': [
    ['Variable', 'a named storage location whose value can change'],
    ['Data Type', 'the classification that defines what values can be stored'],
    ['Conditional', 'a statement that runs code only when a test is true'],
    ['Loop', 'a structure that repeats a block of code'],
    ['Function', 'a reusable block of code that performs one task'],
    ['Array', 'an ordered collection of values accessed by index'],
  ],
  UTS: [
    ['Self-Concept', 'the picture a person holds about who they are'],
    ['Identity', 'the qualities and roles that define a person'],
    ['Self-Esteem', 'the value a person places on themselves'],
    ['Socialization', 'the process of learning the norms of a society'],
    ['Digital Self', 'the identity a person presents online'],
    ['Self-Regulation', 'the ability to manage emotions and behavior toward goals'],
  ],
  RPH: [
    ['Primary Source', 'a first-hand record created during the period studied'],
    ['Secondary Source', 'an interpretation written after the events happened'],
    ['External Criticism', 'the test of whether a document is authentic'],
    ['Internal Criticism', 'the test of whether the content of a document is credible'],
    ['Historiography', 'the study of how history has been written'],
    ['Chronicle', 'an account of events arranged in order of time'],
  ],
  MMW: [
    ['Fibonacci Sequence', 'a series where each term adds the two before it'],
    ['Set', 'a well-defined collection of distinct objects'],
    ['Mean', 'the sum of values divided by how many there are'],
    ['Median', 'the middle value of an ordered data set'],
    ['Proposition', 'a statement that is either true or false'],
    ['Symmetry', 'a balance where a shape matches itself after a transformation'],
  ],
  'PE 1': [
    ['Warm-Up', 'light activity that prepares the body for exercise'],
    ['Endurance', 'the ability to sustain physical effort over time'],
    ['Flexibility', 'the range of motion available at a joint'],
    ['Muscular Strength', 'the maximum force a muscle can produce'],
    ['Cool-Down', 'gentle activity that helps the body recover after exercise'],
    ['Target Heart Rate', 'the pulse range that gives an effective workout'],
  ],
  'FIL 1': [
    ['Wika', 'a system of sounds and symbols used to communicate'],
    ['Kultura', 'the shared way of life of a group of people'],
    ['Lipunan', 'a community of people living under shared institutions'],
    ['Diyalekto', 'a regional variety of a language'],
    ['Rehistro', 'a language variety chosen to fit a situation'],
    ['Bilingguwalismo', 'the ability to use two languages'],
  ],
  'NSTP 1': [
    ['Civic Welfare', 'activities that improve the well-being of a community'],
    ['Volunteerism', 'giving time and effort freely to help others'],
    ['Needs Assessment', 'the process of finding what a community lacks'],
    ['Disaster Preparedness', 'planning done ahead to reduce harm from hazards'],
    ['Citizenship', 'membership in a state with rights and duties'],
    ['Community Immersion', 'direct participation in the daily life of a community'],
  ],
  OOP: [
    ['Class', 'a blueprint used to create objects'],
    ['Object', 'an instance that holds its own state and behavior'],
    ['Encapsulation', 'bundling data with methods and restricting direct access'],
    ['Inheritance', 'a way for one class to reuse the members of another'],
    ['Polymorphism', 'the ability of one interface to behave in different ways'],
    ['Abstraction', 'exposing essential features while hiding the details'],
  ],
  'DISCRETE 2': [
    ['Graph', 'a set of vertices connected by edges'],
    ['Tree', 'a connected graph that contains no cycle'],
    ['Recursion', 'defining something in terms of smaller cases of itself'],
    ['Permutation', 'an arrangement of objects where order matters'],
    ['Combination', 'a selection of objects where order does not matter'],
    ['Boolean Algebra', 'the algebra of values that are true or false'],
  ],
  HUMCOIN: [
    ['Usability', 'how easily and effectively people can use a system'],
    ['Affordance', 'a cue that suggests how an object can be used'],
    ['Feedback', 'a response that tells the user what an action did'],
    ['Prototype', 'an early model used to test a design idea'],
    ['Heuristic Evaluation', 'an expert review of an interface against known principles'],
    ['Accessibility', 'design that people with different abilities can use'],
  ],
  TCW: [
    ['Globalization', 'the growing interconnection of economies and cultures'],
    ['Free Trade', 'exchange between countries with few barriers'],
    ['Sovereignty', 'the authority of a state to govern itself'],
    ['Migration', 'the movement of people from one place to another'],
    ['Global Governance', 'cooperation on problems that cross national borders'],
    ['Sustainable Development', 'progress that does not harm future generations'],
  ],
  AAP: [
    ['Line', 'a mark that defines shape, direction or movement'],
    ['Color', 'the element of art produced by reflected light'],
    ['Composition', 'the arrangement of elements within a work'],
    ['Medium', 'the material used to create an artwork'],
    ['Contrast', 'a strong difference between elements that draws attention'],
    ['Iconography', 'the study of symbols and their meanings in art'],
  ],
  'FIL 3': [
    ['Tula', 'a literary form that uses imagery and rhythm in verses'],
    ['Maikling Kuwento', 'a brief narrative focused on a single main event'],
    ['Tauhan', 'the people or beings who act in a story'],
    ['Tagpuan', 'the time and place where a story happens'],
    ['Banghay', 'the ordered sequence of events in a story'],
    ['Tayutay', 'figurative language used to create vivid meaning'],
  ],
  ACCTGFUND: [
    ['Asset', 'a resource owned that is expected to give future benefit'],
    ['Liability', 'an obligation that a business owes to others'],
    ['Equity', 'the owner claim on assets after debts are subtracted'],
    ['Journal Entry', 'the first record of a transaction with debits and credits'],
    ['Ledger', 'the collection of accounts where entries are posted'],
    ['Trial Balance', 'a list that checks that total debits equal total credits'],
  ],
  'PE 3': [
    ['Footwork', 'controlled movement of the feet to reach good position'],
    ['Serve', 'the stroke that puts the ball or shuttle into play'],
    ['Rally', 'a continuous exchange of shots before a point is won'],
    ['Sportsmanship', 'fair and respectful behavior in competition'],
    ['Drill', 'repeated practice of a specific skill'],
    ['Agility', 'the ability to change direction quickly with control'],
  ],
  'AUTOMATA 1': [
    ['Alphabet', 'a finite set of symbols used to form strings'],
    ['Finite Automaton', 'a machine with a limited number of states'],
    ['Regular Expression', 'a pattern that describes a regular language'],
    ['Context-Free Grammar', 'rules that rewrite a single nonterminal at a time'],
    ['Pushdown Automaton', 'a state machine that also uses a stack'],
    ['Turing Machine', 'an abstract machine with an unlimited read and write tape'],
  ],
  DATACOM: [
    ['Protocol', 'an agreed set of rules for exchanging data'],
    ['Bandwidth', 'the maximum rate of data transfer on a link'],
    ['IP Address', 'a numeric identifier of a device on a network'],
    ['Router', 'a device that forwards packets between networks'],
    ['Switch', 'a device that connects hosts within a local network'],
    ['Latency', 'the delay before data arrives at its destination'],
  ],
  'CS ELEC 1': [
    ['Intelligent Agent', 'a system that perceives its environment and acts on it'],
    ['Heuristic', 'a practical rule that guides a search toward a solution'],
    ['Knowledge Base', 'an organized store of facts and rules'],
    ['Inference Engine', 'the component that derives conclusions from rules'],
    ['Machine Learning', 'methods that improve performance using data'],
    ['Neural Network', 'a model made of layers of connected weighted units'],
  ],
  'SOFTENG 1': [
    ['Requirement', 'a stated need that the software must satisfy'],
    ['Use Case', 'a description of how an actor reaches a goal with a system'],
    ['Waterfall Model', 'a process that moves through phases in strict order'],
    ['Agile', 'an iterative approach that delivers work in small increments'],
    ['Stakeholder', 'anyone who is affected by or influences a project'],
    ['Software Design', 'the plan of the structure and behavior of a system'],
  ],
  'APP SDEV 1': [
    ['API', 'a defined interface that lets programs communicate'],
    ['Framework', 'a reusable foundation that structures an application'],
    ['Version Control', 'a system that tracks changes to source code'],
    ['Database', 'an organized collection of data that can be queried'],
    ['Deployment', 'the act of releasing an application for users'],
    ['Cloud Computing', 'delivering computing resources over the internet'],
  ],
  'CS PROF EL 1': [
    ['Simulation', 'a computer imitation of a real process over time'],
    ['Numerical Method', 'a technique that approximates mathematical solutions'],
    ['Round-Off Error', 'the inaccuracy caused by limited numeric precision'],
    ['Mathematical Model', 'an equation based description of a real system'],
    ['Monte Carlo Method', 'estimation that relies on repeated random sampling'],
    ['Interpolation', 'estimating a value between known data points'],
  ],
  'CS PROF EL 2': [
    ['Process', 'a program that is currently being executed'],
    ['Memory Hierarchy', 'storage levels ordered by speed, size and cost'],
    ['Logic Gate', 'a circuit that applies a basic Boolean operation'],
    ['Cache', 'small fast storage that keeps frequently used data'],
    ['Interrupt', 'a signal that makes the processor handle an event'],
    ['Parallelism', 'performing multiple computations at the same time'],
  ],
  NLP: [
    ['Tokenization', 'splitting text into words or smaller units'],
    ['Stemming', 'reducing a word to a base form by trimming endings'],
    ['Part-of-Speech Tagging', 'labeling each word with its grammatical role'],
    ['Corpus', 'a large collection of texts used for study'],
    ['Word Embedding', 'a numeric vector that represents the meaning of a word'],
    ['Sentiment Analysis', 'detecting the opinion or emotion expressed in text'],
  ],
  'CS THESIS 1': [
    ['Problem Statement', 'a clear description of the issue a study addresses'],
    ['Research Objective', 'a specific result that a study aims to achieve'],
    ['Related Literature', 'previous works that give context to a study'],
    ['Methodology', 'the procedure used to carry out a study'],
    ['Scope and Limitation', 'the boundaries and constraints of a study'],
    ['Citation', 'a reference that credits the source of an idea'],
  ],
  ITREVIEW: [
    ['Normalization', 'organizing tables to reduce redundant data'],
    ['Time Complexity', 'how running time grows as input size grows'],
    ['Encryption', 'converting data into a form only authorized parties can read'],
    ['Subnetting', 'dividing a network into smaller logical networks'],
    ['Unit Testing', 'checking the smallest parts of a program in isolation'],
    ['Deadlock', 'a state where processes wait on each other forever'],
  ],
  BUSINTEG: [
    ['Enterprise System', 'software that integrates the core processes of a business'],
    ['E-Commerce', 'buying and selling goods through electronic networks'],
    ['Business Process', 'a set of related tasks that produces a business result'],
    ['CRM', 'a system for managing relationships with customers'],
    ['Supply Chain', 'the network that moves goods from supplier to customer'],
    ['Business Intelligence', 'turning business data into support for decisions'],
  ],
};