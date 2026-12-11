export const currentGridYear = (now = new Date()) =>
  now.getUTCMonth() < 3 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
