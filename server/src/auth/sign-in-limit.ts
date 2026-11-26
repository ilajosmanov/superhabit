import { createMiddleware } from 'hono/factory';
import {
  convertIPv4BinaryToString,
  convertIPv4MappedIPv6ToIPv4,
  convertIPv6ToBinary,
  distinctRemoteAddr,
  expandIPv6,
  isIPv4MappedIPv6,
} from 'hono/utils/ipaddr';

import type { Route } from '../env';

export const callerOf = (ip: string) => {
  if (distinctRemoteAddr(ip) !== 'IPv6') return ip;
  const binary = convertIPv6ToBinary(ip);
  if (isIPv4MappedIPv6(binary)) {
    return convertIPv4BinaryToString(convertIPv4MappedIPv6ToIPv4(binary));
  }
  return `${expandIPv6(ip).slice(0, 19).toLowerCase()}::/64`;
};

const perIp = (limiter: 'AUTH_LIMIT' | 'ANONYMOUS_LIMIT') =>
  createMiddleware<Route>(async (c, next) => {
    const key = callerOf(c.req.header('cf-connecting-ip') ?? '');
    const { success } = await c.env[limiter].limit({ key });
    if (!success) return c.json({ error: 'too many tries, wait a minute' }, 429);
    await next();
  });

export const signInLimit = perIp('AUTH_LIMIT');

export const anonymousLimit = perIp('ANONYMOUS_LIMIT');
