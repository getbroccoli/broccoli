import express from "express";
import { invalidInput } from "@getbroccoli/sdk";

/** Parses a JSON body of at most `limit` bytes; anything else is refused as invalid input. */
export function jsonBody(limit: number): express.RequestHandler {
  const parse = express.json({ limit, inflate: false });
  return (request, response, next) => {
    parse(request, response, (error?: unknown) => {
      if (error) next(invalidInput([{ field: "body", code: "invalid" }]));
      else next();
    });
  };
}
