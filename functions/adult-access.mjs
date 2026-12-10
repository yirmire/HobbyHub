export function hasCurrentAdultAccess(policyVersion, validUntil, now = Date.now()) {
  return policyVersion === 1 && Number.isFinite(validUntil) && validUntil > now;
}

export function adultAccessVerifier(verifyAccount, readAccess) {
  return async token => {
    const user = await verifyAccount(token);
    if (!user) return null;
    const fields = await readAccess(user.uid, token);
    if (!fields || Object.keys(fields).length !== 2 || fields.policyVersion?.integerValue !== '1') return null;
    return hasCurrentAdultAccess(1, Date.parse(fields.validUntil?.timestampValue)) ? user : null;
  };
}
