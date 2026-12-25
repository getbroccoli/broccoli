import { request as httpRequest } from "node:http";

/** A client that keeps cookies like a browser and sends its own address as the Origin. */
export interface Browser {
  /** Reads the response while the request body is still open. */
  postWithOpenBody(path: string, length: number): Promise<Response>;
  postForm(path: string, body: URLSearchParams, formOrigin: string): Promise<Response>;
  post(path: string, body: unknown, headers?: Record<string, string>): Promise<Response>;
  put(path: string, body: Buffer, headers?: Record<string, string>): Promise<Response>;
  get(path: string): Promise<Response>;
  /** Answers a redirect with the redirect itself instead of following it. */
  getManual(path: string): Promise<Response>;
  graphql(query: string, variables?: Record<string, unknown>): Promise<Response>;
}

export function createBrowser(baseUrl: string | (() => string), origin?: string): Browser {
  const cookies = new Map<string, string>();

  const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

  async function request(
    path: string,
    method: string,
    body?: unknown,
    redirect: "follow" | "manual" = "follow",
    requestOrigin = origin,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const url = typeof baseUrl === "function" ? baseUrl() : baseUrl;
    const response = await fetch(new URL(path, url), {
      method,
      redirect,
      headers: {
        "content-type":
          body instanceof URLSearchParams
            ? "application/x-www-form-urlencoded"
            : Buffer.isBuffer(body)
              ? "application/octet-stream"
              : "application/json",
        origin: requestOrigin ?? url,
        cookie: cookieHeader(),
        ...headers,
      },
      body:
        body instanceof URLSearchParams
          ? body.toString()
          : Buffer.isBuffer(body)
            ? body
            : body === undefined
              ? undefined
              : JSON.stringify(body),
    });

    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0]!;
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      if (value === "") cookies.delete(name);
      else cookies.set(name, value);
    }

    return response;
  }

  return {
    postWithOpenBody(path, length) {
      const url = new URL(path, typeof baseUrl === "function" ? baseUrl() : baseUrl);
      return new Promise((resolve, reject) => {
        const req = httpRequest(
          url,
          {
            method: "POST",
            headers: {
              cookie: cookieHeader(),
              origin: origin ?? url.origin,
              "content-length": length,
              "content-type": "application/octet-stream",
            },
            signal: AbortSignal.timeout(5000),
          },
          (res) => {
            let body = "";
            res.setEncoding("utf8").on("data", (chunk: string) => {
              body += chunk;
            });
            res.on("error", reject);
            res.on("end", () => {
              resolve(new Response(body, { status: res.statusCode }));
              req.destroy();
            });
          },
        );
        req.on("error", reject);
        req.flushHeaders();
      });
    },
    postForm: (path: string, body: URLSearchParams, formOrigin: string) =>
      request(path, "POST", body, "manual", formOrigin),
    post: (path, body, headers) => request(path, "POST", body, "follow", origin, headers),
    put: (path, body, headers) => request(path, "PUT", body, "follow", origin, headers),
    get: (path: string) => request(path, "GET"),
    getManual: (path: string) => request(path, "GET", undefined, "manual"),
    graphql: (query: string, variables?: Record<string, unknown>) =>
      request("/api/graphql", "POST", { query, variables }),
  };
}
