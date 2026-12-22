/**
 * Express 4 does not catch rejected promises returned by async route handlers.
 * An unhandled rejection in Node 24 terminates the process (e.g. a Prisma
 * validation error on one request could take the whole API down).
 *
 * This module wraps Router registration methods so async handlers forward any
 * thrown error / rejected promise to Express's error middleware instead.
 *
 * Import this module FIRST in src/app.ts, before any route modules.
 */
import express from 'express';

const routerProto: any = (express as any).Router;
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'all', 'use'];

function wrapHandler(fn: any): any {
  if (typeof fn !== 'function') return fn;
  // Express error-handling middleware must keep arity 4.
  if (fn.length >= 4) return fn;
  if (fn.__ritesheAsyncWrapped) return fn;

  const wrapped = function (this: any, req: any, res: any, next: any) {
    try {
      const result = fn.call(this, req, res, next);
      if (result && typeof result.then === 'function') {
        return result.catch(next);
      }
      return result;
    } catch (err) {
      return next(err);
    }
  };
  wrapped.__ritesheAsyncWrapped = true;
  return wrapped;
}

if (!(routerProto as any).__ritesheAsyncPatched) {
  for (const method of METHODS) {
    const original = routerProto[method];
    if (typeof original !== 'function') continue;
    routerProto[method] = function (this: any, ...args: any[]) {
      const wrappedArgs = args.map((arg) => (Array.isArray(arg) ? arg.map(wrapHandler) : wrapHandler(arg)));
      return original.apply(this, wrappedArgs);
    };
  }
  routerProto.__ritesheAsyncPatched = true;
}
