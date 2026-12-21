export type RecordRole = 'company_owner' | 'hr_admin' | 'employee';

export interface GuardResult {
  allowed: boolean;
  status: number;
  code?: string;
  error?: string;
}

export function assertCanArchiveOrDeleteEmployee(params: {
  actorRole: RecordRole;
  actorId: string;
  targetRole: RecordRole;
  targetId: string;
  targetStatus?: string;
  activeOwnerCount: number;
  action?: 'archive' | 'deactivate' | 'delete';
}): GuardResult {
  const { actorRole, actorId, targetRole, targetId, activeOwnerCount, action = 'archive' } = params;

  if (actorRole === 'employee') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Employees cannot deactivate, archive, or delete company accounts.',
    };
  }

  if (targetId === actorId) {
    if (targetRole === 'company_owner') {
      return {
        allowed: false,
        status: 403,
        code: 'OWNER_DELETE_PROCESS_REQUIRED',
        error:
          'Company Owner accounts cannot be deactivated or removed directly. Transfer ownership first through the secure ownership process.',
      };
    }
    return {
      allowed: false,
      status: 400,
      code: 'SELF_ACTION_BLOCKED',
      error: 'You cannot deactivate or archive your own active account.',
    };
  }

  if (targetRole === 'company_owner') {
    if (activeOwnerCount <= 1) {
      return {
        allowed: false,
        status: 409,
        code: 'LAST_COMPANY_OWNER',
        error:
          'Cannot deactivate or remove the last active Company Owner. Transfer ownership to another account first.',
      };
    }
    if (actorRole !== 'company_owner') {
      return {
        allowed: false,
        status: 403,
        code: 'OWNER_DELETE_PROCESS_REQUIRED',
        error: 'Only a Company Owner can manage another Company Owner account.',
      };
    }
    if (action === 'delete') {
      return {
        allowed: false,
        status: 403,
        code: 'OWNER_DELETE_PROCESS_REQUIRED',
        error:
          'Company Owner account deletion requires a separate secure ownership transfer process.',
      };
    }
  }

  if (actorRole === 'hr_admin' && targetRole !== 'employee') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN_TARGET_ROLE',
      error: 'HR/Admin can only manage Employee accounts, not HR/Admin or Company Owner accounts.',
    };
  }

  return { allowed: true, status: 200 };
}

export function assertCanChangeEmployeeRole(params: {
  actorRole: RecordRole;
  actorId: string;
  targetRole: RecordRole;
  targetId: string;
  nextRole: RecordRole;
  activeOwnerCount: number;
}): GuardResult {
  const { actorRole, actorId, targetRole, targetId, nextRole, activeOwnerCount } = params;

  if (actorRole !== 'company_owner') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Only a Company Owner can change access roles.',
    };
  }

  if (targetId === actorId && nextRole !== targetRole) {
    return {
      allowed: false,
      status: 403,
      code: 'SELF_ROLE_CHANGE_BLOCKED',
      error: 'You cannot change your own access role.',
    };
  }

  if (targetRole === 'company_owner' && nextRole !== 'company_owner' && activeOwnerCount <= 1) {
    return {
      allowed: false,
      status: 409,
      code: 'LAST_COMPANY_OWNER',
      error: 'Cannot demote the last active Company Owner. Transfer ownership first.',
    };
  }

  return { allowed: true, status: 200 };
}

export function assertCanDeleteJobOpening(candidateCount: number): GuardResult {
  if (candidateCount > 0) {
    return {
      allowed: false,
      status: 409,
      code: 'HAS_DEPENDENCIES',
      error: `This job opening has ${candidateCount} candidate record${candidateCount === 1 ? '' : 's'} linked to it. Close or archive the job opening instead to preserve recruitment history.`,
    };
  }
  return { allowed: true, status: 200 };
}

export function assertCanDeleteSalaryRecord(
  paymentStatus: string,
  actorRole: RecordRole
): GuardResult {
  if (actorRole !== 'company_owner') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Only the Company Owner can delete draft or verified salary records.',
    };
  }

  if (paymentStatus === 'paid') {
    return {
      allowed: false,
      status: 409,
      code: 'PAID_RECORD_LOCKED',
      error:
        'Paid salary records are finalized payroll history and cannot be deleted. Contact support if an accounting adjustment is required.',
    };
  }

  return { allowed: true, status: 200 };
}

export function assertCanEditLeaveRequest(params: {
  actorRole: RecordRole;
  actorEmployeeId: string;
  leaveEmployeeId: string;
  status: string;
}): GuardResult {
  if (params.status !== 'pending') {
    return {
      allowed: false,
      status: 409,
      code: 'LEAVE_NOT_PENDING',
      error: 'Only pending leave requests can be edited.',
    };
  }
  if (params.leaveEmployeeId !== params.actorEmployeeId) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'You can only edit your own pending leave requests.',
    };
  }
  return { allowed: true, status: 200 };
}

export function assertCanCancelLeaveRequest(params: {
  actorRole: RecordRole;
  actorEmployeeId: string;
  leaveEmployeeId: string;
  status: string;
}): GuardResult {
  if (params.status !== 'pending') {
    return {
      allowed: false,
      status: 409,
      code: 'LEAVE_NOT_PENDING',
      error: 'Only pending leave requests can be cancelled.',
    };
  }

  const isOwner = params.leaveEmployeeId === params.actorEmployeeId;
  const isManager = params.actorRole === 'company_owner' || params.actorRole === 'hr_admin';
  if (!isOwner && !isManager) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'You do not have permission to cancel this leave request.',
    };
  }

  return { allowed: true, status: 200 };
}
