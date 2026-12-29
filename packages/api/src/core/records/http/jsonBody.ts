import express from "express";
import { invalidInput } from "@getbroccoli/sdk";

/** Parses a JSON body of at most `limit` bytes; anything else is refused as invalid input, a larger one as `too_large`. */
export function jsonBody(limit: number): express.RequestHandler {
  const parse = express.json({ limit, inflate: false });
  return (request, response, next) => {
    parse(request, response, (error?: unknown) => {
      if (!error) return next();
      const code = (error as { status?: unknown }).status === 413 ? "too_large" : "invalid";
      next(invalidInput([{ field: "body", code }]));
    });
  };
}
