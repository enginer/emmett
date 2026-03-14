import { EmmettError, type EventStore } from '@event-driven-io/emmett';

/////////////////////////////////////////
////////// Roles & Metadata
/////////////////////////////////////////

// Technical roles — fine-grained permissions within business roles.
// A business role "Admin" maps to technical roles ["ROLE_CLERK", "ROLE_ADMIN"].
// A business role "Clerk" maps to technical role ["ROLE_CLERK"].

export type Role = 'ROLE_CLERK' | 'ROLE_ADMIN';

export interface SecurityMetadata {
  userId: string;
  roles: Role[];
  [key: string]: unknown;
}

/////////////////////////////////////////
////////// Access Denied Error
/////////////////////////////////////////

export class AccessDeniedError extends EmmettError {
  constructor(
    public readonly requiredRoles: Role[],
    public readonly actualRoles: Role[],
  ) {
    super(
      `Access denied. Required roles: [${requiredRoles.join(', ')}], ` +
        `actual roles: [${actualRoles.join(', ')}]`,
    );
    this.name = 'AccessDeniedError';
  }
}

/////////////////////////////////////////
////////// Secured Command Handler
/////////////////////////////////////////

// The key pattern from Chapter 40:
// Roles are carried as metadata on commands.
// Before executing the handler, we check if the user's roles
// satisfy the required roles. If not, throw AccessDeniedError.
//
// This keeps the domain logic free from security concerns —
// security is enforced at the command handler level via metadata.

export const secured = <TMetadata extends SecurityMetadata>(
  requiredRoles: Role[],
  metadata: TMetadata,
): void => {
  const hasRequiredRoles = requiredRoles.every((required) =>
    metadata.roles.includes(required),
  );

  if (!hasRequiredRoles) {
    throw new AccessDeniedError(requiredRoles, metadata.roles);
  }
};

// Legacy TypeScript decorator — equivalent to @Secured("ROLE_ADMIN")
// in the book's Kotlin/Axon examples. Intercepts the method call,
// extracts SecurityMetadata from the first argument's metadata field,
// and checks roles before executing the handler.

export function Secured(...requiredRoles: Role[]) {
  return function (
    _target: unknown,
    _propertyKey: string,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor {
    const original = descriptor.value;
    descriptor.value = function (...args: unknown[]) {
      const command = args[0] as { metadata: SecurityMetadata };
      secured(requiredRoles, command.metadata);
      return original.apply(this, args);
    };
    return descriptor;
  };
}

/////////////////////////////////////////
////////// Express Middleware
/////////////////////////////////////////

// In a real system, roles would come from an OAuth2/OIDC token
// (e.g., Keycloak). For this sample, we extract them from headers.
// The middleware parses:
//   X-User-Id: clerk-1
//   X-User-Roles: ROLE_CLERK,ROLE_ADMIN

import type { Request, Response, NextFunction } from 'express';

export const extractSecurityMetadata = (request: Request): SecurityMetadata => {
  const userId = request.headers['x-user-id'];
  const rolesHeader = request.headers['x-user-roles'];

  if (typeof userId !== 'string' || userId.length === 0) {
    throw new AccessDeniedError([], []);
  }

  const roles: Role[] =
    typeof rolesHeader === 'string'
      ? (rolesHeader.split(',').map((r) => r.trim()) as Role[])
      : [];

  return { userId, roles };
};
