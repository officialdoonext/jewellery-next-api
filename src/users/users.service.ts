import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser, TenantRequestContext } from '../auth/auth.types';
import { buildPaginationMeta } from '../common/dto/pagination.dto';
import { DatabaseService } from '../database/database.service';
import { employeeInvitations } from '../database/schema/auth.schema';
import { roles, tenantMemberships, userBranchAccess } from '../database/schema/rbac.schema';
import { users } from '../database/schema/users.schema';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import type {
  AcceptInvitationDto,
  CreateInvitationDto,
  UpdateEmployeeStatusDto,
} from './dto/users.dto';
import { UsersRepository } from './users.repository';

function generateInvitationToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly database: DatabaseService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async inviteEmployee(ctx: TenantRequestContext, dto: CreateInvitationDto, requestId?: string) {
    const { rawToken, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + dto.expiresInHours * 60 * 60 * 1000);
    const uniqueBranchIds = dto.hasAllBranchAccess ? [] : Array.from(new Set(dto.branchIds));

    try {
      return await this.database.withTenantContext(
        {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          hasAllBranchAccess: ctx.hasAllBranchAccess,
        },
        async (tx) => {
          await this.subscriptionsService.assertSubscriptionActiveAndUserQuota(
            ctx.tenantId,
            ctx.userId,
            tx,
          );

          const role = await this.usersRepository.findRoleForTenantAssignment(
            tx,
            ctx.tenantId,
            dto.roleId,
          );
          if (!role) {
            throw new BadRequestException(
              'Selected role is invalid or cannot be assigned to a tenant member',
            );
          }

          if (!dto.hasAllBranchAccess) {
            const branchesValid = await this.usersRepository.verifyBranchesBelongToTenant(
              tx,
              ctx.tenantId,
              uniqueBranchIds,
            );
            if (!branchesValid) {
              throw new BadRequestException(
                'One or more branchIds do not belong to the current tenant',
              );
            }
          }

          const [existingUser] = await tx
            .select({ id: users.id })
            .from(users)
            .innerJoin(tenantMemberships, eq(tenantMemberships.userId, users.id))
            .where(and(eq(tenantMemberships.tenantId, ctx.tenantId), eq(users.email, dto.email)))
            .limit(1);

          if (existingUser) {
            throw new ConflictException(
              'A user with this email is already a member of this tenant',
            );
          }

          const [invitation] = await tx
            .insert(employeeInvitations)
            .values({
              tenantId: ctx.tenantId,
              email: dto.email,
              fullName: dto.fullName ?? null,
              mobileNumber: dto.mobileNumber ?? null,
              roleId: role.id,
              hasAllBranchAccess: dto.hasAllBranchAccess,
              branchIds: uniqueBranchIds,
              tokenHash,
              status: 'PENDING',
              expiresAt,
              invitedBy: ctx.userId,
            })
            .returning({
              id: employeeInvitations.id,
              tenantId: employeeInvitations.tenantId,
              email: employeeInvitations.email,
              fullName: employeeInvitations.fullName,
              roleId: employeeInvitations.roleId,
              hasAllBranchAccess: employeeInvitations.hasAllBranchAccess,
              branchIds: employeeInvitations.branchIds,
              status: employeeInvitations.status,
              expiresAt: employeeInvitations.expiresAt,
              createdAt: employeeInvitations.createdAt,
            });

          await this.auditLogs.record(
            {
              tenantId: ctx.tenantId,
              actorUserId: ctx.userId,
              action: 'EMPLOYEE_INVITED',
              resourceType: 'employee_invitation',
              resourceId: invitation!.id,
              requestId,
              metadata: {
                email: dto.email,
                roleCode: role.code,
                branchCount: uniqueBranchIds.length,
                hasAllBranchAccess: dto.hasAllBranchAccess,
              },
            },
            tx,
          );

          return {
            invitation: invitation!,
            invitationToken: rawToken,
          };
        },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('uq_employee_invitations_pending_email') ||
          error.message.includes('duplicate key'))
      ) {
        throw new ConflictException('A pending invitation already exists for this email');
      }
      throw error;
    }
  }

  async listInvitations(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.usersRepository.listInvitations(
      ctx.tenantId,
      ctx.userId,
      page,
      limit,
    );
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async resendInvitation(ctx: TenantRequestContext, invitationId: string, requestId?: string) {
    const { rawToken, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const [updated] = await tx
          .update(employeeInvitations)
          .set({ tokenHash, expiresAt })
          .where(
            and(
              eq(employeeInvitations.id, invitationId),
              eq(employeeInvitations.tenantId, ctx.tenantId),
              eq(employeeInvitations.status, 'PENDING'),
            ),
          )
          .returning({
            id: employeeInvitations.id,
            email: employeeInvitations.email,
            status: employeeInvitations.status,
            expiresAt: employeeInvitations.expiresAt,
          });

        if (!updated) {
          throw new NotFoundException('Pending invitation not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'EMPLOYEE_INVITATION_RESENT',
            resourceType: 'employee_invitation',
            resourceId: invitationId,
            requestId,
          },
          tx,
        );

        return {
          invitation: updated,
          invitationToken: rawToken,
        };
      },
    );
  }

  async revokeInvitation(ctx: TenantRequestContext, invitationId: string, requestId?: string) {
    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const [revoked] = await tx
          .update(employeeInvitations)
          .set({
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedBy: ctx.userId,
          })
          .where(
            and(
              eq(employeeInvitations.id, invitationId),
              eq(employeeInvitations.tenantId, ctx.tenantId),
              eq(employeeInvitations.status, 'PENDING'),
            ),
          )
          .returning({
            id: employeeInvitations.id,
            email: employeeInvitations.email,
            status: employeeInvitations.status,
            revokedAt: employeeInvitations.revokedAt,
          });

        if (!revoked) {
          throw new NotFoundException('Pending invitation not found');
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'EMPLOYEE_INVITATION_REVOKED',
            resourceType: 'employee_invitation',
            resourceId: invitationId,
            requestId,
          },
          tx,
        );

        return revoked;
      },
    );
  }

  async acceptInvitation(
    currentUser: AuthenticatedUser,
    dto: AcceptInvitationDto,
    requestId?: string,
  ) {
    const tokenHash = hashToken(dto.token);
    const invitation = await this.usersRepository.findInvitationByTokenHash(
      currentUser.userId,
      tokenHash,
    );

    if (!invitation) {
      throw new NotFoundException('Invitation token is invalid');
    }

    if (invitation.status !== 'PENDING') {
      throw new BadRequestException(`Invitation is already ${invitation.status.toLowerCase()}`);
    }

    if (invitation.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('Invitation has expired');
    }

    if (invitation.email.toLowerCase() !== currentUser.email.toLowerCase()) {
      throw new ForbiddenException(
        'Authenticated user email does not match the invited email address',
      );
    }

    return this.database.withTenantContext(
      {
        tenantId: invitation.tenantId,
        userId: currentUser.userId,
        hasAllBranchAccess: true,
      },
      async (tx) => {
        const [existingMembership] = await tx
          .select({ id: tenantMemberships.id })
          .from(tenantMemberships)
          .where(
            and(
              eq(tenantMemberships.tenantId, invitation.tenantId),
              eq(tenantMemberships.userId, currentUser.userId),
            ),
          )
          .limit(1);

        if (existingMembership) {
          throw new ConflictException('User is already a member of this tenant');
        }

        await this.subscriptionsService.assertSubscriptionActiveAndUserQuota(
          invitation.tenantId,
          currentUser.userId,
          tx,
        );

        const role = await this.usersRepository.findRoleForTenantAssignment(
          tx,
          invitation.tenantId,
          invitation.roleId,
        );
        if (!role) {
          throw new BadRequestException('Invited role is no longer valid');
        }

        if (!invitation.hasAllBranchAccess) {
          const validBranches = await this.usersRepository.verifyBranchesBelongToTenant(
            tx,
            invitation.tenantId,
            invitation.branchIds,
          );
          if (!validBranches) {
            throw new BadRequestException(
              'One or more invited branches are no longer valid for this tenant',
            );
          }
        }

        const now = new Date();
        const [membership] = await tx
          .insert(tenantMemberships)
          .values({
            tenantId: invitation.tenantId,
            userId: currentUser.userId,
            roleId: invitation.roleId,
            status: 'ACTIVE',
            hasAllBranchAccess: invitation.hasAllBranchAccess,
            invitedBy: invitation.invitedBy,
            invitedAt: invitation.createdAt,
            joinedAt: now,
          })
          .returning();

        if (!invitation.hasAllBranchAccess && invitation.branchIds.length > 0) {
          await tx.insert(userBranchAccess).values(
            invitation.branchIds.map((branchId, idx) => ({
              tenantId: invitation.tenantId,
              membershipId: membership!.id,
              userId: currentUser.userId,
              branchId,
              isDefault: idx === 0,
              grantedBy: invitation.invitedBy,
            })),
          );
        }

        await tx
          .update(employeeInvitations)
          .set({
            status: 'ACCEPTED',
            acceptedByUserId: currentUser.userId,
            acceptedAt: now,
          })
          .where(eq(employeeInvitations.id, invitation.id));

        await this.auditLogs.record(
          {
            tenantId: invitation.tenantId,
            actorUserId: currentUser.userId,
            action: 'EMPLOYEE_INVITATION_ACCEPTED',
            resourceType: 'tenant_membership',
            resourceId: membership!.id,
            requestId,
            metadata: {
              invitationId: invitation.id,
              roleCode: role.code,
              branchIds: invitation.branchIds,
            },
          },
          tx,
        );

        return {
          membership: membership!,
          tenantId: invitation.tenantId,
          roleCode: role.code,
          hasAllBranchAccess: invitation.hasAllBranchAccess,
          branchIds: invitation.branchIds,
        };
      },
    );
  }

  async listTenantUsers(ctx: TenantRequestContext, page: number, limit: number) {
    const { items, total } = await this.usersRepository.listTenantUsers(
      ctx.tenantId,
      ctx.userId,
      page,
      limit,
    );
    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async updateEmployeeStatus(
    ctx: TenantRequestContext,
    targetUserId: string,
    dto: UpdateEmployeeStatusDto,
    requestId?: string,
  ) {
    if (targetUserId === ctx.userId && dto.status === 'SUSPENDED') {
      throw new BadRequestException('You cannot suspend your own active membership');
    }

    return this.database.withTenantContext(
      {
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        hasAllBranchAccess: ctx.hasAllBranchAccess,
      },
      async (tx) => {
        const [member] = await tx
          .select({
            id: tenantMemberships.id,
            roleCode: roles.code,
            status: tenantMemberships.status,
          })
          .from(tenantMemberships)
          .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
          .where(
            and(
              eq(tenantMemberships.tenantId, ctx.tenantId),
              eq(tenantMemberships.userId, targetUserId),
            ),
          )
          .limit(1);

        if (!member) {
          throw new NotFoundException('Employee membership not found in this tenant');
        }

        if (member.roleCode === 'BUSINESS_OWNER' && dto.status === 'SUSPENDED') {
          const [ownerCountRow] = await tx
            .select({ total: count() })
            .from(tenantMemberships)
            .innerJoin(roles, eq(roles.id, tenantMemberships.roleId))
            .where(
              and(
                eq(tenantMemberships.tenantId, ctx.tenantId),
                eq(tenantMemberships.status, 'ACTIVE'),
                eq(roles.code, 'BUSINESS_OWNER'),
              ),
            );

          if (Number(ownerCountRow?.total ?? 0) <= 1) {
            throw new BadRequestException('Cannot suspend the last active Business Owner');
          }
        }

        const [updated] = await tx
          .update(tenantMemberships)
          .set({
            status: dto.status,
            suspendedAt: dto.status === 'SUSPENDED' ? new Date() : null,
          })
          .where(
            and(
              eq(tenantMemberships.tenantId, ctx.tenantId),
              eq(tenantMemberships.userId, targetUserId),
            ),
          )
          .returning();

        if (dto.status === 'SUSPENDED') {
          await this.usersRepository.revokeUserSessionsInTx(tx, targetUserId);
        }

        await this.auditLogs.record(
          {
            tenantId: ctx.tenantId,
            actorUserId: ctx.userId,
            action: 'EMPLOYEE_STATUS_UPDATED',
            resourceType: 'tenant_membership',
            resourceId: updated!.id,
            requestId,
            metadata: { targetUserId, status: dto.status },
          },
          tx,
        );

        return updated!;
      },
    );
  }
}
