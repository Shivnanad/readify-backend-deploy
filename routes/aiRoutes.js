import express from 'express';
import { getAiStatus, chatWithAssistant, summarizeBook } from '../controllers/aiController.js';

const router = express.Router();

router.get('/status', getAiStatus);
router.post('/chat', chatWithAssistant);
router.post('/summarize', summarizeBook);

export default router;
