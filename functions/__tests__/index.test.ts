/// <reference types="jest" />
type RequestHandler = (req: unknown, res: MockResponse) => void;

interface MockResponse {
  status: jest.Mock<MockResponse, [number]>;
  json: jest.Mock<MockResponse, [Record<string, unknown>]>;
}

const mockInitializeApp = jest.fn();
const mockSetGlobalOptions = jest.fn();
const mockOnRequest = jest.fn((handler: RequestHandler) => handler);
const mockOnCall = jest.fn((handler: unknown) => handler);

jest.mock('firebase-admin/app', () => ({
  initializeApp: mockInitializeApp,
}));

jest.mock('firebase-functions/v2', () => ({
  setGlobalOptions: mockSetGlobalOptions,
}));

jest.mock('firebase-functions/params', () => ({
  defineSecret: jest.fn((name: string) => ({
    name,
    value: () => process.env[name] ?? '',
  })),
}));

jest.mock('firebase-functions/v2/https', () => ({
  onRequest: mockOnRequest,
  onCall: mockOnCall,
  HttpsError: class HttpsError extends Error {
    constructor(public readonly code: string, message: string) {
      super(message);
    }
  },
}));

function createMockResponse(): MockResponse {
  const res = {} as MockResponse;
  res.status = jest.fn((_code: number) => res);
  res.json = jest.fn((_body: Record<string, unknown>) => res);
  return res;
}

describe('functions health endpoint', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.GEMINI_MODEL_PRIMARY;
    delete process.env.GEMINI_MODEL_FALLBACK;
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('initializes Firebase Admin and sets v2 global options on module load', () => {
    jest.isolateModules(() => {
      require('../src/index');
    });

    expect(mockInitializeApp).toHaveBeenCalledTimes(1);
    expect(mockSetGlobalOptions).toHaveBeenCalledWith({
      region: 'us-central1',
      maxInstances: 10,
    });
    expect(mockOnRequest).toHaveBeenCalledTimes(2);
  });

  // covers: REQ-5, REQ-6
  it('returns 200 with false model flags when env variables are unset', () => {
    let healthHandler!: RequestHandler;
    jest.isolateModules(() => {
      ({ health: healthHandler } = require('../src/index'));
    });

    const res = createMockResponse();
    healthHandler({}, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      service: 'hearth-functions',
      modelPrimaryConfigured: false,
      modelFallbackConfigured: false,
    });
  });

  // covers: REQ-6
  it('reports configured model flags without leaking model names or API secrets', () => {
    process.env.GEMINI_MODEL_PRIMARY = 'gemini-2.5-flash';
    process.env.GEMINI_MODEL_FALLBACK = 'gemini-2.5-flash-lite';
    process.env.GEMINI_API_KEY = 'super-secret-api-key';

    let healthHandler!: RequestHandler;
    jest.isolateModules(() => {
      ({ health: healthHandler } = require('../src/index'));
    });

    const res = createMockResponse();
    healthHandler({}, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      service: 'hearth-functions',
      modelPrimaryConfigured: true,
      modelFallbackConfigured: true,
    });

    const serialized = JSON.stringify(res.json.mock.calls[0]?.[0]);
    expect(serialized).not.toContain('super-secret-api-key');
    expect(serialized).not.toContain('gemini-2.5-flash');
  });

  it('handles partial configuration when only primary model is set', () => {
    process.env.GEMINI_MODEL_PRIMARY = 'gemini-2.5-flash';

    let healthHandler!: RequestHandler;
    jest.isolateModules(() => {
      ({ health: healthHandler } = require('../src/index'));
    });

    const res = createMockResponse();
    healthHandler({}, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      service: 'hearth-functions',
      modelPrimaryConfigured: true,
      modelFallbackConfigured: false,
    });
  });
});
