import express from "express";

/** Parses a JSON request body up to `limit` bytes, answering 400 for anything else. */
export function readJsonBody(limit: number): express.RequestHandler {
  const parse = express.json({ limit, inflate: false });
  return (request, response, next) => {
    parse(request, response, (error?: unknown) => {
      if (error) response.status(400).json({});
      else next();
    });
  };
}
