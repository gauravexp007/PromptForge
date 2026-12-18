import { Router } from 'express';
import { validate } from '../middleware/validate.ts';
import type { TokenizerService } from '../services/tokenizer.service.ts';
import {
  TokenCountRequestSchema,
  type TokenCountRequest,
  type TokenCountResponse,
} from '../types/api.ts';

export function createTokensRouter(tokenizer: TokenizerService): Router {
  const router = Router();

  router.post('/count', validate(TokenCountRequestSchema, 'body'), (req, res) => {
    const body = req.body as TokenCountRequest;
    const payload: TokenCountResponse = {
      tokens: tokenizer.count(body.text),
    };
    res.status(200).json(payload);
  });

  return router;
}
