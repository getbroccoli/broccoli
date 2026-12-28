import { onTestFinished } from "vitest";

import { type Browser, expect, test, TestEnv, type TestEnvOptions } from "#test/support";

const READ_RECEIPT_READING = `query {
  setup { id ai { id source receiptReading { allowed available } } }
}`;

const SET_RECEIPT_READING = `mutation SetReceiptReading($input: AiReceiptReadingInput!) {
  system {
    setReceiptReading(input: $input) {
      ai { id receiptReading { allowed available } }
      error { __typename ... on Error { message } }
    }
  }
}`;

test("the setup holder reads receipt reading off and available on a self-hosted instance", async () => {
  const browser = await setupHolder();

  const response = await browser.graphql(READ_RECEIPT_READING);

  expect(await response.json()).toEqual({
    data: {
      setup: {
        id: "instance",
        ai: {
          id: "ai",
          source: "BROCCOLI_AI",
          receiptReading: { allowed: false, available: true },
        },
      },
    },
  });
});

test("the setup holder turns receipt reading on and off", async () => {
  const browser = await setupHolder();

  const turnedOn = await browser.graphql(SET_RECEIPT_READING, { input: { allowed: true } });
  expect(await turnedOn.json()).toEqual({
    data: {
      system: {
        setReceiptReading: {
          ai: { id: "ai", receiptReading: { allowed: true, available: true } },
          error: null,
        },
      },
    },
  });
  expect(await (await browser.graphql(READ_RECEIPT_READING)).json()).toEqual({
    data: {
      setup: {
        id: "instance",
        ai: {
          id: "ai",
          source: "BROCCOLI_AI",
          receiptReading: { allowed: true, available: true },
        },
      },
    },
  });

  const turnedOff = await browser.graphql(SET_RECEIPT_READING, { input: { allowed: false } });
  expect(await turnedOff.json()).toEqual({
    data: {
      system: {
        setReceiptReading: {
          ai: { id: "ai", receiptReading: { allowed: false, available: true } },
          error: null,
        },
      },
    },
  });
  expect(await (await browser.graphql(READ_RECEIPT_READING)).json()).toEqual({
    data: {
      setup: {
        id: "instance",
        ai: {
          id: "ai",
          source: "BROCCOLI_AI",
          receiptReading: { allowed: false, available: true },
        },
      },
    },
  });
});

test("refuses turning receipt reading on when the instance uses its own OpenRouter key", async () => {
  const browser = await setupHolder({ openRouterKey: "own-key" });

  expect(await (await browser.graphql(READ_RECEIPT_READING)).json()).toEqual({
    data: {
      setup: {
        id: "instance",
        ai: {
          id: "ai",
          source: "OPENROUTER",
          receiptReading: { allowed: false, available: false },
        },
      },
    },
  });
  const refused = await browser.graphql(SET_RECEIPT_READING, { input: { allowed: true } });
  expect(await refused.json()).toEqual({
    data: {
      system: {
        setReceiptReading: {
          ai: null,
          error: {
            __typename: "UnavailableError",
            message: "Receipt reading isn’t available on this workspace yet.",
          },
        },
      },
    },
  });
  expect(await (await browser.graphql(READ_RECEIPT_READING)).json()).toEqual({
    data: {
      setup: {
        id: "instance",
        ai: {
          id: "ai",
          source: "OPENROUTER",
          receiptReading: { allowed: false, available: false },
        },
      },
    },
  });
});

test("setup suggests receipt reading before the setup holder chooses an AI source", async () => {
  const browser = await setupHolder();

  const response = await browser.graphql("{ setup { ai { suggestsReceiptReading } } }");

  expect(await response.json()).toEqual({
    data: { setup: { ai: { suggestsReceiptReading: true } } },
  });
});

async function setupHolder(options: TestEnvOptions = {}): Promise<Browser> {
  const env = await TestEnv.start(options);
  onTestFinished(() => env.stop());
  return env.startSetupAtImport();
}
