import { Router } from 'express';
import type { TemplateService } from '../services/template.service.ts';

export function createTemplatesRouter(templateService: TemplateService): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.status(200).json(templateService.list());
  });

  return router;
}
