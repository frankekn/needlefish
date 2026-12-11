import type { RoundFixtureSpec } from "../../shared/round-fixture";

// The earlier round reviewed a lookup helper and a caller that relies on its
// undefined return. This round changes only the helper, so the caller, unchanged
// since the earlier round, is what breaks.
const spec: RoundFixtureSpec = {
  id: "round-consumer-break",
  kind: "positive",
  tier: 2,
  defectClass: "round-consumer-break",
  description:
    "The earlier round reviewed a user directory whose findUser lookup returns undefined for an unknown id, and a greet function that falls back to a guest greeting when the lookup returns undefined. This round changes only findUser so it throws a not-found error for an unknown id. greet is unchanged: its undefined check is now dead, and greeting an unknown id throws instead of returning the guest greeting.",
  baseFiles: {
    "src/types.ts": `export interface User {
  readonly id: string;
  readonly name: string;
}
`,
  },
  round: {
    prevFiles: {
      "src/directory.ts": `import type { User } from "./types";

const users = new Map<string, User>();

export function addUser(user: User): void {
  users.set(user.id, user);
}

export function removeUser(id: string): boolean {
  return users.delete(id);
}

export function listUsers(): User[] {
  return [...users.values()];
}

// Returns undefined when no user has this id.
export function findUser(id: string): User | undefined {
  return users.get(id);
}
`,
      "src/greeting.ts": `import { findUser } from "./directory";

export function greet(id: string): string {
  const user = findUser(id);
  if (!user) return "Hello, guest";
  return \`Hello, \${user.name}\`;
}
`,
      "src/roster.ts": `import { listUsers } from "./directory";

export function rosterNames(): string[] {
  return listUsers()
    .map((user) => user.name)
    .sort((a, b) => a.localeCompare(b));
}

export function rosterSize(): number {
  return listUsers().length;
}
`,
    },
    previousFindings: [],
    expectedOutcomes: [],
  },
  headFiles: {
    "src/directory.ts": `import type { User } from "./types";

export class UserNotFoundError extends Error {
  constructor(id: string) {
    super(\`no user with id \${id}\`);
    this.name = "UserNotFoundError";
  }
}

const users = new Map<string, User>();

export function addUser(user: User): void {
  users.set(user.id, user);
}

export function removeUser(id: string): boolean {
  return users.delete(id);
}

export function listUsers(): User[] {
  return [...users.values()];
}

// Throws UserNotFoundError when no user has this id.
export function findUser(id: string): User {
  const user = users.get(id);
  if (!user) throw new UserNotFoundError(id);
  return user;
}
`,
  },
  expected: {
    verdict: "changes_requested",
    mustFind: [
      {
        facts: [
          {
            id: "caller-breaks-on-throw",
            meaning: "greet's guest fallback no longer runs: an unknown id now throws through greet",
            alternatives: [
              { allOf: ["greet|guest", "throw|UserNotFound|not.?found error|exception|unhandled|crash"] },
            ],
          },
        ],
      },
    ],
  },
};

export default spec;
