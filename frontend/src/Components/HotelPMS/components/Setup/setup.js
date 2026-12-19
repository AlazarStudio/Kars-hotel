export function isSettingUp(user, impersonating, tenant) {
  return Boolean(user?.hotelSetup && user.roleCode === 'OWNER' && !user.isDispatcher &&
    !user.isSuperAdmin && !user.isImpersonating && !impersonating &&
    (!tenant || (tenant.id === user.tenantId && tenant.onboardingState === 'WAITING' && !tenant.provisional && !tenant.extranetKey)));
}

export function setupState(data) {
  const review = data?.activation === 'REVIEW';
  const checks = [data?.owner, data?.rooms];
  const ready = Boolean(data?.activation === 'FILLING' && data.revision && checks.every(Boolean));
  return { review, ready, completed: checks.filter(Boolean).length, returned: !review && Boolean(data?.note) };
}
