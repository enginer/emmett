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
