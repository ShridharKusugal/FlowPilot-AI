import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createAuthRouter, requireAuth } from './server/authRoutes.ts';
import { createWorkflowRouter } from './server/workflowRoutes.ts';
import { createMysqlRouter } from './server/mysqlRoutes.ts';
import { closeMysqlPool } from './server/mysqlDb.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Lightweight server-side RAG retriever (token TF-IDF overlap with field weighting)
interface PolicyDocInput {
  id?: string;
  code: string;
  title: string;
  category: string;
  description: string;
  excerpt?: string;
  ruleType: string;
  active?: boolean;
}

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['the', 'and', 'for', 'with', 'are', 'that', 'this', 'from', 'must', 'have', 'not', 'all', 'can'].includes(w));
}

function retrieveRelevantPolicies(queryText: string, policies: PolicyDocInput[], topK = 5) {
  const qTokens = new Set(tokenize(queryText));
  const scored = policies
    .filter((p) => p.active !== false)
    .map((p) => {
      const bodyTokens = tokenize(`${p.code} ${p.title} ${p.category} ${p.description} ${p.excerpt || ''}`);
      let hits = 0;
      for (const t of bodyTokens) {
        if (qTokens.has(t)) hits += 1;
      }
      // Boost domain-critical procurement rules if financial/vendor cues exist
      const lowerQ = queryText.toLowerCase();
      let boost = 0;
      if (/(laptop|buy|purchase|procure|cost|budget|₹|rs|inr|usd|\$|vendor|order|hardware|license|software)/.test(lowerQ)) {
        if (['budget_threshold', 'budget_check', 'vendor_verification', 'po_approval_gate'].includes(p.ruleType)) {
          boost += 2.5;
        }
      }
      if (/(urgent|day|days|deadline|sla|delay|overdue|escalat)/.test(lowerQ) && p.ruleType === 'sla_escalation') {
        boost += 2;
      }
      const normScore = bodyTokens.length > 0 ? hits / Math.sqrt(bodyTokens.length) : 0;
      const score = Number((normScore + boost).toFixed(3));
      return {
        policy: p,
        score,
        excerpt: p.excerpt || p.description.slice(0, 220),
      };
    })
    .filter((item) => item.score > 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored.length > 0
    ? scored
    : policies.filter((p) => p.active !== false).slice(0, topK).map((p) => ({
        policy: p,
        score: 0.2,
        excerpt: p.excerpt || p.description.slice(0, 220),
      }));
}

function parseJsonSafe<T>(raw: string | undefined, fallbackMsg: string): T {
  if (!raw || !raw.trim()) {
    throw new Error(fallbackMsg);
  }
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned) as T;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'flowpilot-ai-engine', timestamp: new Date().toISOString() });
});

// Authentication, Demo Mode & Admin User Management routes
app.use('/api', createAuthRouter());

// Workflow Centre DAG, Policy Checks, Quotations & Execution Timeline routes
app.use('/api', createWorkflowRouter());

// Optional self-hosted MySQL connection layer (env-configured, admin-gated)
app.use('/api', createMysqlRouter());

// Stage 1: Request Understanding Agent (Gemini Interactions API + strict JSON Schema)
app.post('/api/ai/extract-request', requireAuth, async (req, res) => {
  try {
    const { text, departments } = req.body as {
      text?: string;
      departments?: Array<{ code: string; name: string }>;
    };

    if (!text || typeof text !== 'string' || text.trim().length < 5) {
      return res.status(400).json({ error: 'Please provide a business request description of at least 5 characters.' });
    }
    if (text.length > 4000) {
      return res.status(400).json({ error: 'Request text exceeds maximum length of 4,000 characters.' });
    }

    const deptList =
      Array.isArray(departments) && departments.length > 0
        ? departments.map((d) => `${d.code}: ${d.name}`).join(', ')
        : 'DEV: Development, FIN: Finance, PROC: Procurement, HR: HR, IT: IT, ADM: Administration';

    const todayIso = new Date().toISOString().slice(0, 10);
    const ai = getAiClient();

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Current date: ${todayIso}\nAvailable department codes: ${deptList}\n\nEmployee request:\n"${text.trim()}"`,
      system_instruction: `You are the Request Understanding Agent inside FlowPilot AI for TechNova Solutions.
Extract structured business request details strictly from the provided text.
RULES:
1. NEVER invent missing financial figures, quantities, or specifications. If a cost, quantity, delivery date, or justification is not explicitly stated, set it to null (or empty string for justification) and add a clear entry to missingInformation and a short question to clarificationQuestions.
2. Convert Indian currency strings like "₹3,00,000" or "3 lakh" to numeric 300000 with currency "INR". Convert "$5,000" to 5000 with currency "USD".
3. If the text says "within ten days" or "in 10 days", compute the ISO date (YYYY-MM-DD) relative to the current date provided.
4. Pick the closest departmentCode from the provided list; default to "DEV" only if clearly engineering/development, otherwise leave empty string "" if ambiguous and mention it in missingInformation.
5. Keep title concise (4-10 words), factual, and natural title case.
6. Set priority to "high" if urgent or deadline <= 10 days, "critical" if <= 3 days or production outage, otherwise "medium".`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            requestType: {
              type: 'string',
              enum: ['procurement', 'it_access', 'software_license', 'travel', 'hiring', 'facilities', 'vendor_onboarding', 'other'],
            },
            description: { type: 'string' },
            departmentCode: { type: 'string' },
            itemsSummary: { type: 'string' },
            quantity: { type: 'number', nullable: true },
            specifications: { type: 'string' },
            estimatedCost: { type: 'number', nullable: true },
            currency: { type: 'string' },
            priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
            requiredDate: { type: 'string', nullable: true },
            justification: { type: 'string' },
            missingInformation: { type: 'array', items: { type: 'string' } },
            clarificationQuestions: { type: 'array', items: { type: 'string' } },
            confidenceNote: { type: 'string' },
          },
          required: [
            'title',
            'requestType',
            'description',
            'departmentCode',
            'itemsSummary',
            'specifications',
            'currency',
            'priority',
            'justification',
            'missingInformation',
            'clarificationQuestions',
            'confidenceNote',
          ],
        },
      },
      store: false,
    });

    const extracted = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'The AI model returned an empty response during extraction.'
    );
    res.json({ extracted, agent: 'Request Understanding Agent', model: MODEL_NAME });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extract request details.';
    console.error('extract-request error:', message);
    res.status(502).json({ error: message });
  }
});

// Stage 2: Policy Intelligence Agent (RAG Retrieval + Gemini Policy Explanation)
app.post('/api/ai/policy-rag', requireAuth, async (req, res) => {
  try {
    const { requestSummary, estimatedCost, currency, departmentName, policies } = req.body as {
      requestSummary?: string;
      estimatedCost?: number;
      currency?: string;
      departmentName?: string;
      policies?: PolicyDocInput[];
    };

    if (!requestSummary || !Array.isArray(policies) || policies.length === 0) {
      return res.status(400).json({ error: 'requestSummary and policies array are required.' });
    }

    const retrieved = retrieveRelevantPolicies(requestSummary, policies, 5);
    const contextBlock = retrieved
      .map(
        (r) =>
          `[${r.policy.code}] ${r.policy.title} (${r.policy.category}, ruleType=${r.policy.ruleType})\nExcerpt: ${r.excerpt}\nRelevance Score: ${r.score}`
      )
      .join('\n\n');

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Request Summary: ${requestSummary}\nDepartment: ${departmentName || 'General'}\nEstimated Cost: ${currency || 'INR'} ${estimatedCost ?? 0}\n\nRetrieved Policy Documents:\n${contextBlock}`,
      system_instruction: `You are the Policy Intelligence Agent for FlowPilot AI.
Explain clearly how the retrieved organisational policies apply to this request.
Be factual, reference exact policy codes (e.g. POL-001, POL-003), and do NOT override or invent policy rules. Note that deterministic backend validation enforces final compliance.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            applicablePolicies: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  title: { type: 'string' },
                  relevanceExplanation: { type: 'string' },
                  complianceAction: { type: 'string' },
                },
                required: ['code', 'title', 'relevanceExplanation', 'complianceAction'],
              },
            },
            riskNotes: { type: 'array', items: { type: 'string' } },
          },
          required: ['summary', 'applicablePolicies', 'riskNotes'],
        },
      },
      store: false,
    });

    const analysis = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'Empty policy analysis response from model.'
    );
    res.json({
      retrieved: retrieved.map((r) => ({ code: r.policy.code, title: r.policy.title, score: r.score, excerpt: r.excerpt })),
      analysis,
      agent: 'Policy Intelligence Agent',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Policy retrieval failed.';
    console.error('policy-rag error:', message);
    res.status(502).json({ error: message });
  }
});

// Stage 3: Workflow Planning Agent (proposes task narrative & SLA risk note alongside deterministic DAG)
app.post('/api/ai/plan-notes', requireAuth, async (req, res) => {
  try {
    const { title, requestType, estimatedCost, currency, departmentName, requiredDate, approvalChain } = req.body as {
      title?: string;
      requestType?: string;
      estimatedCost?: number;
      currency?: string;
      departmentName?: string;
      requiredDate?: string;
      approvalChain?: string[];
    };

    if (!title) {
      return res.status(400).json({ error: 'Request title is required.' });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Request: ${title}\nType: ${requestType || 'procurement'}\nDepartment: ${departmentName || 'General'}\nCost: ${currency || 'INR'} ${estimatedCost ?? 0}\nRequired Date: ${requiredDate || 'Not specified'}\nEnforced Approval Chain: ${(approvalChain || []).join(' -> ')}`,
      system_instruction: `You are the Workflow Planning Agent. Provide a crisp executive execution brief (2-3 sentences), list 2-3 key operational checkpoints, and note any parallelization opportunity. Never suggest skipping required human approvals.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            executionBrief: { type: 'string' },
            checkpoints: { type: 'array', items: { type: 'string' } },
            parallelizationNote: { type: 'string' },
          },
          required: ['executionBrief', 'checkpoints', 'parallelizationNote'],
        },
      },
      store: false,
    });

    const plan = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'Empty workflow planning response from model.'
    );
    res.json({ plan, agent: 'Workflow Planning Agent' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Workflow planning failed.';
    console.error('plan-notes error:', message);
    res.status(502).json({ error: message });
  }
});

// Stage 5: Monitoring & Analysis Agent (generates evidence-based recommendations from REAL bottlenecks)
app.post('/api/ai/analyze-bottlenecks', requireAuth, async (req, res) => {
  try {
    const { bottlenecks, departmentStats } = req.body as {
      bottlenecks?: Array<{
        taskTitle: string;
        departmentId: string;
        expectedHours: number;
        actualHours: number;
        delayHours: number;
        explanation: string;
      }>;
      departmentStats?: Array<{ department: string; avgHours: number; overdueCount: number; completedCount: number }>;
    };

    if (!Array.isArray(bottlenecks) || bottlenecks.length === 0) {
      return res.status(400).json({ error: 'No recorded bottlenecks provided for analysis.' });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Observed Bottlenecks (from persistent workflow execution records):\n${JSON.stringify(bottlenecks.slice(0, 12), null, 2)}\n\nDepartment Metrics:\n${JSON.stringify(departmentStats || [], null, 2)}`,
      system_instruction: `You are the Monitoring and Analysis Agent in FlowPilot AI.
Generate concrete, evidence-based operational improvement recommendations strictly grounded in the provided bottleneck records and department metrics.
Every recommendation MUST cite the exact task name, expected vs actual hours, and delay hours from the input data.
Do NOT invent statistics or claim reinforcement learning.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            executiveSummary: { type: 'string' },
            recommendations: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  departmentId: { type: 'string' },
                  evidence: { type: 'string' },
                  recommendation: { type: 'string' },
                  impactEstimate: { type: 'string' },
                },
                required: ['title', 'departmentId', 'evidence', 'recommendation', 'impactEstimate'],
              },
            },
          },
          required: ['executiveSummary', 'recommendations'],
        },
      },
      store: false,
    });

    const result = parseJsonSafe<Record<string, unknown>>(
      interaction.output_text,
      'Empty analysis response from model.'
    );
    res.json({ result, agent: 'Monitoring and Analysis Agent' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Process intelligence analysis failed.';
    console.error('analyze-bottlenecks error:', message);
    res.status(502).json({ error: message });
  }
});

// Deterministic RAG search helper (works without LLM call too)
app.post('/api/policies/search', requireAuth, (req, res) => {
  const { query, policies } = req.body as { query?: string; policies?: PolicyDocInput[] };
  if (!query || !Array.isArray(policies)) {
    return res.status(400).json({ error: 'query and policies are required.' });
  }
  const results = retrieveRelevantPolicies(query, policies, 6);
  res.json({ results });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlowPilot AI server listening on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    void closeMysqlPool().finally(() => {
      server.close(() => process.exit(0));
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
