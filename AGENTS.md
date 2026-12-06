# Rules

## language-typescript

### Anti-Patterns

#### 🎯 Directives
- NEVER use `any`. ALWAYS use `unknown` if the type is truly dynamic, and narrow it.
- NEVER use `as Type` assertions to bypass the type checker. ALWAYS use type annotations or type guards.
- NEVER use `enum`. ALWAYS use union types of string literals (e.g., `type Status = 'open' | 'closed'`).
- NEVER use non-null assertions (`!`). ALWAYS handle `null` or `undefined` explicitly.
- NEVER create "God Classes" or "Helper" classes. ALWAYS adhere to the Single Responsibility Principle.
- NEVER use primitive obsession. ALWAYS wrap domain concepts in Value Objects.
- NEVER use magic numbers or strings. ALWAYS extract them into named constants.
- NEVER use nested `if/else` or `switch` statements for type checking. ALWAYS use polymorphism or object mapping.

#### 📝 Examples
##### ✅ DO
```typescript
type Status = 'active' | 'inactive';
function handleStatus(status: Status) { ... }
```
##### ❌ DON'T
```typescript
enum Status { Active, Inactive }
function handleStatus(status: any) { ... }
```

### Architecture and Structure

#### 🎯 Directives
- ALWAYS separate business logic (Domain) from infrastructure (DB, UI, Frameworks).
- ALWAYS use Dependency Injection to pass dependencies into classes or functions.
- ALWAYS program to interfaces, not concrete implementations.
- ALWAYS group files by feature or use case (Vertical Slicing), NOT by technical type (e.g., controllers, services).
- ALWAYS keep functions small (under 20 lines) and classes focused on a single responsibility.
- ALWAYS apply the Dependency Inversion Principle: high-level modules MUST NOT depend on low-level modules.
- NEVER mix orchestration (high-level) and execution (low-level) in the same function.

#### 📝 Examples
##### ✅ DO
```typescript
// src/features/createUser/
export class CreateUserUseCase {
  constructor(private userRepo: IUserRepository) {}
}
```
##### ❌ DON'T
```typescript
// src/services/UserService.ts
import { PostgresUserRepo } from '../repos/PostgresUserRepo';
export class UserService {
  private repo = new PostgresUserRepo();
}
```

### Code Style and Formatting

#### 🎯 Directives
- ALWAYS use Prettier and ESLint for automated formatting and linting.
- ALWAYS use `const` by default. Use `let` only when reassignment is necessary. NEVER use `var`.
- ALWAYS use arrow functions for callbacks and anonymous functions.
- ALWAYS use object destructuring and spread operators for object manipulation.
- ALWAYS keep lines under 100-120 characters.
- ALWAYS place the caller function immediately above the callee function (Stepdown Rule).
- NEVER use horizontal alignment for variable assignments.
- ALWAYS use early returns (Guard Clauses) to avoid deep nesting.

#### 📝 Examples
##### ✅ DO
```typescript
function processUser(user: User): void {
  if (!user.isActive) return;
  // process active user
}
```
##### ❌ DON'T
```typescript
function processUser(user: User): void {
  if (user.isActive) {
    // process active user
  }
}
```

### Configuration and Environment

#### 🎯 Directives
- ALWAYS enable `strict: true` in `tsconfig.json`.
- ALWAYS enable `noImplicitAny: true` and `strictNullChecks: true`.
- ALWAYS configure `sourceMap: true` for debugging.
- ALWAYS use `transpileOnly` or tools like `swc`/`esbuild` for fast development builds.
- NEVER use command-line flags for compiler options; ALWAYS use `tsconfig.json`.
- ALWAYS validate environment variables at startup using a schema validation library (e.g., Zod).

#### 📝 Examples
##### ✅ DO
```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true
  }
}
```
##### ❌ DON'T
```json
{
  "compilerOptions": {
    "strict": false
  }
}
```

### Dependency Management

#### 🎯 Directives
- ALWAYS place `@types/*` packages in `devDependencies`, NEVER in `dependencies`.
- ALWAYS place `typescript` in `devDependencies`.
- ALWAYS ensure the major and minor versions of a library match its `@types` package.
- ALWAYS isolate third-party dependencies behind custom interfaces (Adapter Pattern).
- NEVER leak third-party types into the core domain model.

#### 📝 Examples
##### ✅ DO
```json
{
  "dependencies": {
    "lodash": "^4.17.21"
  },
  "devDependencies": {
    "@types/lodash": "^4.14.197",
    "typescript": "^5.0.0"
  }
}
```
##### ❌ DON'T
```json
{
  "dependencies": {
    "@types/lodash": "^4.14.197",
    "typescript": "^5.0.0"
  }
}
```

### Documentation and Comments

#### 🎯 Directives
- ALWAYS write code that explains itself through expressive naming and structure.
- ALWAYS use comments to explain *WHY* a decision was made, NEVER *WHAT* the code is doing.
- ALWAYS use TSDoc (`/** ... */`) for public APIs, interfaces, and complex functions.
- NEVER leave commented-out code. Delete it; version control will remember it.
- NEVER use redundant comments that restate the method signature.
- NEVER include type information in TSDoc tags (e.g., `@param {string} name`); rely on TypeScript annotations.

#### 📝 Examples
##### ✅ DO
```typescript
/**
 * Calculates the final price including regional tax.
 * @param basePrice The pre-tax price
 */
function calculateTotal(basePrice: number): number { ... }
```
##### ❌ DON'T
```typescript
// This function calculates the total
// @param {number} basePrice
function calculateTotal(basePrice: number): number { ... }
```

### Error Handling

#### 🎯 Directives
- ALWAYS use custom Error classes that extend `Error` for domain-specific failures.
- ALWAYS prefer returning a `Result` or `Either` monad for expected business logic failures instead of throwing exceptions.
- NEVER use exceptions for normal control flow.
- NEVER return `null` or `undefined` to indicate an error; return an explicit failure state or empty collection.
- ALWAYS wrap third-party API calls in `try/catch` and map their exceptions to domain-specific errors.

#### 📝 Examples
##### ✅ DO
```typescript
type Result<T, E = Error> = { success: true; value: T } | { success: false; error: E };

function getUser(id: string): Result<User, UserNotFoundError> { ... }
```
##### ❌ DON'T
```typescript
function getUser(id: string): User | null {
  // Returns null on error, forcing null checks everywhere
}
```

### Logging and Observability

#### 🎯 Directives
- ALWAYS use a structured logging library (e.g., Pino, Winston) instead of `console.log`.
- ALWAYS include contextual metadata (e.g., request ID, user ID) in log entries.
- ALWAYS log at appropriate levels (`error`, `warn`, `info`, `debug`).
- NEVER log sensitive information (PII, passwords, tokens).
- ALWAYS instrument critical business paths with metrics and tracing.

#### 📝 Examples
##### ✅ DO
```typescript
logger.info({ userId: user.id, action: 'login' }, 'User logged in successfully');
```
##### ❌ DON'T
```typescript
console.log(`User ${user.id} logged in successfully`);
```

### Naming Conventions

#### 🎯 Directives
- ALWAYS use `camelCase` for variables, functions, and class instances.
- ALWAYS use `PascalCase` for classes, interfaces, types, and enums.
- ALWAYS use `UPPER_SNAKE_CASE` for global constants.
- ALWAYS use kebab-case for file and directory names (e.g., `user-controller.ts`).
- ALWAYS use intention-revealing names. Avoid abbreviations and single-letter variables (except in short loops).
- ALWAYS prefix boolean variables with `is`, `has`, `can`, or `should`.
- NEVER use Hungarian notation or type prefixes (e.g., `IUser`, `strName`).

#### 📝 Examples
##### ✅ DO
```typescript
const isActive = true;
class UserAccount { ... }
const MAX_RETRIES = 3;
```
##### ❌ DON'T
```typescript
const active = true;
class user_account { ... }
const maxRetries = 3;
```

### Performance and Optimization

#### 🎯 Directives
- ALWAYS prioritize code readability and maintainability over premature optimization.
- ALWAYS measure performance before applying optimizations.
- ALWAYS use asynchronous non-blocking I/O operations (`async`/`await`).
- ALWAYS use `Promise.all` for independent concurrent asynchronous operations.
- NEVER block the Node.js event loop with heavy synchronous computations.
- ALWAYS paginate or stream large datasets instead of loading them entirely into memory.

#### 📝 Examples
##### ✅ DO
```typescript
const [users, posts] = await Promise.all([getUsers(), getPosts()]);
```
##### ❌ DON'T
```typescript
const users = await getUsers();
const posts = await getPosts(); // Unnecessarily sequential
```

### Security and Validation

#### 🎯 Directives
- ALWAYS validate and sanitize all external input at the system boundaries using a schema validation library (e.g., Zod, Yup).
- NEVER trust client-side data.
- ALWAYS use parameterized queries or ORMs to prevent SQL injection.
- NEVER store plain-text passwords; ALWAYS use strong hashing algorithms (e.g., bcrypt, Argon2).
- ALWAYS implement rate limiting and authentication/authorization on API endpoints.
- NEVER use `eval()` or `Function()` with dynamic strings.

#### 📝 Examples
##### ✅ DO
```typescript
import { z } from 'zod';
const UserSchema = z.object({ email: z.string().email(), age: z.number().min(18) });
const userData = UserSchema.parse(req.body);
```
##### ❌ DON'T
```typescript
const userData = req.body as User; // Unsafe, no runtime validation
```

### Testing Standards

#### 🎯 Directives
- ALWAYS write tests using the Arrange-Act-Assert (Given-When-Then) pattern.
- ALWAYS ensure tests are deterministic and independent of each other.
- ALWAYS use a fresh fixture/state for every test (e.g., using `beforeEach`).
- ALWAYS mock external dependencies (I/O, network, time) to keep tests fast and reliable.
- ALWAYS prioritize integration tests over isolated unit tests for higher confidence.
- NEVER test internal implementation details; test observable behavior and public APIs.
- NEVER use shared mutable state across tests.

#### 📝 Examples
##### ✅ DO
```typescript
test('calculates total with tax', () => {
  // Arrange
  const cart = new Cart([{ price: 100 }]);
  // Act
  const total = cart.calculateTotal(0.1);
  // Assert
  expect(total).toBe(110);
});
```
##### ❌ DON'T
```typescript
test('calculates total', () => {
  cart.addItem({ price: 100 });
  expect(cart.calculateTotal(0.1)).toBe(110);
  cart.addItem({ price: 50 }); // State bleeds into next assertion
  expect(cart.calculateTotal(0.1)).toBe(165);
});
```

### Type Safety

#### 🎯 Directives
- ALWAYS use explicit return types for functions and methods.
- ALWAYS use Tagged/Discriminated Unions to model mutually exclusive states.
- ALWAYS use `readonly` for arrays and objects that should not be mutated.
- ALWAYS use `Record<K, V>` or `Map` instead of index signatures (`[key: string]: any`).
- ALWAYS use `satisfies` to validate an object's shape without widening its inferred type.
- NEVER use return-only generics (e.g., `function get<T>(): T`); force the caller to assert or validate.
- ALWAYS use exhaustiveness checking (`never`) in `switch` statements over union types.

#### 📝 Examples
##### ✅ DO
```typescript
type State = 
  | { status: 'loading' }
  | { status: 'success'; data: string }
  | { status: 'error'; error: Error };

function handleState(state: State) {
  if (state.status === 'success') {
    console.log(state.data);
  }
}
```
##### ❌ DON'T
```typescript
type State = {
  isLoading: boolean;
  data?: string;
  error?: Error;
};
```

