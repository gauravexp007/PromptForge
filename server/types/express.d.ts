export interface RequestUser {
  id: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      user: RequestUser;
      abortController: AbortController;
    }
  }
}

export {};
