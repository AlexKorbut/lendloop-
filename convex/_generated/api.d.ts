/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as activity from "../activity.js";
import type * as http from "../http.js";
import type * as items from "../items.js";
import type * as lib_activity from "../lib/activity.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_canonical from "../lib/canonical.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_hmac from "../lib/hmac.js";
import type * as lib_httpAuth from "../lib/httpAuth.js";
import type * as lib_lifecycle from "../lib/lifecycle.js";
import type * as lib_rbac from "../lib/rbac.js";
import type * as lib_retry from "../lib/retry.js";
import type * as lib_time from "../lib/time.js";
import type * as loans from "../loans.js";
import type * as notifications from "../notifications.js";
import type * as users from "../users.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  http: typeof http;
  items: typeof items;
  "lib/activity": typeof lib_activity;
  "lib/auth": typeof lib_auth;
  "lib/canonical": typeof lib_canonical;
  "lib/constants": typeof lib_constants;
  "lib/errors": typeof lib_errors;
  "lib/hmac": typeof lib_hmac;
  "lib/httpAuth": typeof lib_httpAuth;
  "lib/lifecycle": typeof lib_lifecycle;
  "lib/rbac": typeof lib_rbac;
  "lib/retry": typeof lib_retry;
  "lib/time": typeof lib_time;
  loans: typeof loans;
  notifications: typeof notifications;
  users: typeof users;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
