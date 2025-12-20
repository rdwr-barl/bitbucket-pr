# PROJECT_CONTEXT.md - Template

> **Note**: This is an optional file you can add to your repository root.  
> If present, the AI will use this context when reviewing PRs.

---

# Project Context for AI Reviewer

## Project Overview

**Project Name**: [Your Project Name]  
**Type**: [Web App / API / Library / CLI Tool / etc.]  
**Tech Stack**: [Node.js, React, PostgreSQL, etc.]  
**Purpose**: [Brief description of what this project does]

## Architecture

### High-Level Architecture
```
[Describe your system architecture]
Example:
- Frontend: React SPA
- Backend: Node.js REST API
- Database: PostgreSQL
- Cache: Redis
- Queue: Bull
```

### Key Design Patterns
- [Pattern 1]: [When/where it's used]
- [Pattern 2]: [When/where it's used]

Example:
- Repository Pattern: All database access goes through repositories in `src/repositories/`
- Service Layer: Business logic in `src/services/`, controllers are thin
- Factory Pattern: Used for creating database connections

## Coding Standards

### Code Style
- [Describe your style preferences]

Example:
- Use functional components with hooks (no class components)
- Prefer `async/await` over `.then()` chains
- Use TypeScript strict mode
- Max function length: 50 lines
- Max file length: 300 lines

### Naming Conventions
- Files: `kebab-case.js`
- Classes: `PascalCase`
- Functions/Variables: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- Database tables: `snake_case`

### Import Order
1. External libraries
2. Internal modules
3. Relative imports
4. Type imports

### File Organization
```
src/
├── api/          # API routes
├── services/     # Business logic
├── repositories/ # Database layer
├── models/       # Data models
├── utils/        # Utilities
└── config/       # Configuration
```

## Key Principles

### What We Value
- [ ] **Simplicity**: Simple solution beats clever solution
- [ ] **Readability**: Code is read 10x more than written
- [ ] **Testing**: New features require tests
- [ ] **Documentation**: Complex logic needs comments
- [ ] **Performance**: Consider N+1 queries, caching

### What We Avoid
- [ ] Premature optimization
- [ ] Magic numbers/strings
- [ ] Deep nesting (max 3 levels)
- [ ] God classes/functions
- [ ] Tight coupling

## Technology-Specific Guidelines

### Database
- Always use parameterized queries (prevent SQL injection)
- Add indexes for frequently queried columns
- Use transactions for multi-step operations
- Migrations must be reversible

### API Design
- RESTful endpoints
- Use proper HTTP methods (GET, POST, PUT, DELETE)
- Return appropriate status codes
- Validate all inputs
- Use pagination for lists

### Error Handling
- Always catch errors from async operations
- Log errors with context
- Return user-friendly error messages
- Don't expose internal details in production

### Security Checklist
- [ ] Input validation on all endpoints
- [ ] Authentication on protected routes
- [ ] SQL injection prevention (parameterized queries)
- [ ] XSS prevention (escape output)
- [ ] CSRF protection
- [ ] Rate limiting on public endpoints
- [ ] No secrets in code

## Testing Standards

### Required Tests
- Unit tests for business logic
- Integration tests for API endpoints
- Edge cases and error paths

### Test Structure
```javascript
describe('Feature', () => {
  describe('specific behavior', () => {
    it('should do X when Y', () => {
      // Given
      // When
      // Then
    });
  });
});
```

## Dependencies

### Approved Libraries
- [List libraries your team uses and approves]

### When Adding New Dependencies
- Check if it's actively maintained
- Review security advisories
- Consider bundle size impact
- Get team approval for major additions

## Common Patterns in This Codebase

### Error Responses
```javascript
// Standard error response format
{
  error: 'User-friendly message',
  code: 'ERROR_CODE',
  details: {} // Optional
}
```

### Service Layer Pattern
```javascript
// Services are where business logic lives
class UserService {
  async createUser(userData) {
    // Validate
    // Transform
    // Save to DB via repository
    // Return
  }
}
```

### Repository Pattern
```javascript
// Repositories handle database operations
class UserRepository {
  async findById(id) {
    return db.query('SELECT * FROM users WHERE id = ?', [id]);
  }
}
```

## Known Issues & Technical Debt

- [Issue 1]: [Description and why it exists]
- [Issue 2]: [Description and plan to address]

Example:
- Legacy auth system: Still using sessions, plan to migrate to JWT
- Monolithic structure: Planning to split into microservices in Q2

## Review Focus Areas for This Project

When reviewing PRs for this project, pay extra attention to:

1. **Database Performance**: We have large tables, watch for N+1 queries
2. **Authentication**: Security is critical, verify auth checks
3. **API Consistency**: Ensure new endpoints match existing patterns
4. **Test Coverage**: All new features need tests
5. **Error Handling**: Must handle edge cases gracefully

## Team Preferences

### Comments
- Comment "why", not "what" (code shows what)
- Complex algorithms need explanation
- Public APIs need JSDoc

### Git
- Commit messages: `type: description` (e.g., `feat: add user login`)
- One logical change per commit
- Squash before merging to main

### Code Review
- PRs should be < 400 lines when possible
- Self-review before requesting review
- Address all comments before merging

## Additional Resources

- [Architecture Diagram](docs/architecture.png)
- [API Documentation](docs/api.md)
- [Database Schema](docs/schema.sql)
- [Coding Standards Doc](docs/coding-standards.md)

---

**Last Updated**: [Date]  
**Maintained By**: [Team/Person]

## Instructions for AI Reviewer

Based on the above context:

1. **Enforce** our coding standards and patterns
2. **Flag** violations of security checklist
3. **Suggest** improvements aligned with our principles
4. **Check** that new code matches existing patterns
5. **Verify** tests are included where required

Be more strict on:
- Security issues
- Performance problems (especially database)
- Pattern violations

Be more lenient on:
- Style preferences (if linter passes)
- Minor optimizations
- Subjective design choices
