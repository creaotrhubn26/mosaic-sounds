import type { Config } from "@netlify/functions";
import { withLambda } from "@netlify/aws-lambda-compat";
import serverless from "serverless-http";
import app from "../../src/app";

// The whole Express API runs as one Netlify function. serverless-http turns the Lambda-style
// event into Node req/res for Express; withLambda adapts that to Netlify's modern function
// shape so the function can own the /api/* path directly.
const handler = serverless(app);

export default withLambda(handler as Parameters<typeof withLambda>[0]);

export const config: Config = {
  path: "/api/*",
  // AI picks run in their own rate-limited function (ai-picks.mts).
  excludedPath: ["/api/ai/*"],
};
