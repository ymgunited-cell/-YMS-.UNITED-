import path from "node:path";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  CloudAuthorizationError,
  getCloudPlatform,
  OutboundSecurityError,
  type IncomingFilePayload,
  type ProjectCategory,
  type ProviderTier,
  type WorkerCapability,
} from "@workspace/yms-cloud";
import { requireAuthenticatedUser } from "../../middlewares/auth";
import { requireUserId } from "../openai/require-user";
import { ymsAiEngine } from "../../lib/yms-ai-engine";

const router: IRouter = Router();
router.use(requireAuthenticatedUser);

function getOrchestratedCloud() {
  const cloud = getCloudPlatform();
  cloud.setAiPlanner(ymsAiEngine.createCloudAiPlanner());
  return cloud;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".wasm": "application/wasm",
};

function getTemplateFiles(templateId: string): {
  name: string;
  category: ProjectCategory;
  description: string;
  files: IncomingFilePayload[];
} | null {
  switch (templateId) {
    case "html5-game":
      return {
        name: "Neon Defender HTML5",
        category: "game",
        description: "لعبة أكشن HTML5 Canvas خفيفة تعمل داخل بيئة المتصفح المعزولة بدون تحميل على الجهاز.",
        files: [
          {
            path: "index.html",
            content: `<!DOCTYPE html>
<html lang="ar">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Neon Defender — YMS Cloud Sandbox</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#090d16;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;padding:12px;user-select:none}
  .hud{display:flex;gap:20px;margin-bottom:10px;font-size:14px;font-weight:600;color:#38bdf8}
  canvas{border:1px solid #1e293b;border-radius:10px;background:radial-gradient(circle at top,#111827,#050811);max-width:100%;touch-action:none}
  .controls{display:flex;gap:12px;margin-top:10px}
  button{background:#0ea5e9;color:#082f49;border:0;padding:10px 18px;border-radius:8px;font-weight:700;font-size:14px;cursor:pointer}
  button:active{transform:scale(.97)}
</style>
</head>
<body>
  <div class="hud">
    <span>النقاط: <b id="score">0</b></span>
    <span>الطاقة: <b id="hp">100%</b></span>
    <span>الوضع: Cloud Browser Sandbox</span>
  </div>
  <canvas id="game" width="540" height="320"></canvas>
  <div class="controls">
    <button id="left">يسار</button>
    <button id="fire">إطلاق</button>
    <button id="right">يمين</button>
  </div>
<script>
const c=document.getElementById('game'),ctx=c.getContext('2d');
let px=270,score=0,hp=100,bullets=[],enemies=[],keys={};
const sEl=document.getElementById('score'),hEl=document.getElementById('hp');
document.addEventListener('keydown',e=>keys[e.key]=true);
document.addEventListener('keyup',e=>keys[e.key]=false);
document.getElementById('left').onclick=()=>{px=Math.max(24,px-28)};
document.getElementById('right').onclick=()=>{px=Math.min(c.width-24,px+28)};
document.getElementById('fire').onclick=()=>{bullets.push({x:px,y:280})};
c.addEventListener('pointermove',e=>{if(e.buttons){const r=c.getBoundingClientRect();px=Math.max(24,Math.min(c.width-24,(e.clientX-r.left)*(c.width/r.width)));}});
setInterval(()=>{if(enemies.length<7)enemies.push({x:24+Math.random()*(c.width-48),y:-15,vy:1.1+Math.random()*1.2});},900);
function loop(){
  ctx.clearRect(0,0,c.width,c.height);
  if(keys['ArrowLeft']||keys['a'])px=Math.max(24,px-4);
  if(keys['ArrowRight']||keys['d'])px=Math.min(c.width-24,px+4);
  if(keys[' ']&&Math.random()<0.25)bullets.push({x:px,y:280});
  ctx.fillStyle='#0ea5e9';ctx.beginPath();ctx.moveTo(px,275);ctx.lineTo(px-16,302);ctx.lineTo(px+16,302);ctx.closePath();ctx.fill();
  ctx.fillStyle='#38bdf8';
  bullets=bullets.filter(b=>{b.y-=6;ctx.fillRect(b.x-2,b.y,4,10);return b.y>0;});
  ctx.fillStyle='#f43f5e';
  enemies=enemies.filter(e=>{
    e.y+=e.vy;
    ctx.beginPath();ctx.arc(e.x,e.y,11,0,Math.PI*2);ctx.fill();
    for(let i=bullets.length-1;i>=0;i--){
      if(Math.hypot(bullets[i].x-e.x,bullets[i].y-e.y)<15){bullets.splice(i,1);score+=10;sEl.textContent=score;return false;}
    }
    if(e.y>c.height){hp=Math.max(0,hp-10);hEl.textContent=hp+'%';if(hp===0){hp=100;score=0;sEl.textContent=0;hEl.textContent='100%';}return false;}
    return true;
  });
  requestAnimationFrame(loop);
}
loop();
</script>
</body>
</html>`,
          },
        ],
      };

    case "web-app":
      return {
        name: "Budget & Task Studio Web App",
        category: "web",
        description: "تطبيق ويب تفاعلي خفيف يُخصص له خادم مجاني واحد دون تقسيم غير مبرر.",
        files: [
          {
            path: "index.html",
            content: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>YMS Cloud Web App Preview</title>
<style>
  body{margin:0;background:#0f172a;color:#f8fafc;font-family:system-ui,sans-serif;padding:20px}
  .box{max-width:520px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:18px}
  h2{margin:0 0 10px;font-size:18px;color:#38bdf8}
  .row{display:flex;gap:8px;margin-bottom:14px}
  input{flex:1;background:#0f172a;border:1px solid #334155;color:#f8fafc;padding:10px;border-radius:8px}
  button{background:#0ea5e9;color:#082f49;border:0;padding:10px 16px;border-radius:8px;font-weight:700;cursor:pointer}
  li{display:flex;justify-content:space-between;padding:8px 10px;background:#0f172a;border:1px solid #334155;border-radius:8px;margin-bottom:6px;font-size:14px}
</style>
</head>
<body>
  <div class="box">
    <h2>تطبيق المهام السحابي (Single-Worker Web App)</h2>
    <div class="row">
      <input id="inp" placeholder="أضف مهمة للاختبار..." />
      <button id="add">إضافة</button>
    </div>
    <ul id="list" style="list-style:none;padding:0;margin:0"></ul>
  </div>
<script>
const list=document.getElementById('list'),inp=document.getElementById('inp');
const items=['تهيئة التخزين السحابي','اختبار البث من السحابة'];
function render(){list.innerHTML=items.map((t,i)=>'<li><span>'+t+'</span><button onclick="del('+i+')">حذف</button></li>').join('');}
window.del=i=>{items.splice(i,1);render();};
document.getElementById('add').onclick=()=>{if(inp.value.trim()){items.unshift(inp.value.trim());inp.value='';render();}};
render();
</script>
</body>
</html>`,
          },
        ],
      };

    case "cloud-app":
      return {
        name: "Cloud Notes & Metrics App",
        category: "application",
        description: "تطبيق إنتاجية سحابي تفاعلي يعمل داخل بيئة عزل المتصفح بدون استهلاك موارد التابلت.",
        files: [
          {
            path: "index.html",
            content: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Cloud Notes & Metrics App</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#090d16;color:#f8fafc;font-family:system-ui,sans-serif;padding:20px}
  .wrap{max-width:640px;margin:0 auto;display:grid;gap:14px}
  .card{background:#111827;border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:16px}
  h2{margin:0 0 6px;font-size:16px;color:#38bdf8}
  p{margin:0;font-size:12px;color:#94a3b8}
  textarea{width:100%;min-height:110px;background:#090d16;border:1px solid rgba(255,255,255,.1);color:#f8fafc;border-radius:10px;padding:12px;font-family:inherit;resize:vertical}
  .row{display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:12px;color:#94a3b8}
  button{background:#0ea5e9;color:#041421;border:0;border-radius:8px;padding:9px 16px;font-weight:700;cursor:pointer}
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h2>تطبيق الملاحظات السحابي (Application Sandbox)</h2>
      <p>يعمل على عقدة واحدة خفيفة مع عدّاد فوري للكلمات والأحرف.</p>
    </div>
    <div class="card">
      <textarea id="note" placeholder="اكتب ملاحظاتك هنا لتجربة التطبيق التفاعلي..."></textarea>
      <div class="row">
        <span id="stats">0 كلمة · 0 حرف</span>
        <button id="clear">مسح النص</button>
      </div>
    </div>
  </div>
<script>
const note=document.getElementById('note'),stats=document.getElementById('stats');
function update(){const t=note.value.trim();const w=t?t.split(/\\s+/).length:0;stats.textContent=w+' كلمة · '+note.value.length+' حرف';}
note.addEventListener('input',update);
document.getElementById('clear').onclick=()=>{note.value='';update();};
</script>
</body>
</html>`,
          },
          {
            path: "app.manifest.json",
            content: JSON.stringify({ name: "Cloud Notes App", category: "application", singleWorker: true }, null, 2),
          },
        ],
      };

    case "ai-pipeline":
      return {
        name: "Distributed AI & Log Analyzer",
        category: "ai",
        description: "مشروع ذكاء اصطناعي/معالجة مهام قابل للتقسيم إلى مهام فرعية (Analyze -> Inference -> Aggregate).",
        files: [
          {
            path: "pipeline.py",
            content: `# Distributed AI Pipeline Descriptor
# Splitable multi-stage workflow for YMS Cloud Scheduler
STAGES = ["extract_features", "batch_inference", "aggregate_summary"]

def run_stage(stage_name: str, payload: dict) -> dict:
    return {"stage": stage_name, "status": "ready", "items": len(payload.get("records", []))}
`,
          },
          {
            path: "requirements.txt",
            content: "numpy==2.1.0\ntransformers==4.46.0\n",
          },
          {
            path: "config.json",
            content: JSON.stringify(
              {
                pipeline: "distributed-batch-analysis",
                statelessWorkers: true,
                chunks: 3,
              },
              null,
              2,
            ),
          },
        ],
      };

    case "native-gpu-game":
      return {
        name: "3D Unreal Engine Build (GPU Required)",
        category: "game",
        description: "نموذج لاختبار صدق المجدول: يتطلب GPU وبيئة تشغيل أصلية، ويُرفض بأمان إذا لم يتوفر خادم GPU مجاني.",
        files: [
          {
            path: "EngineLauncher.exe",
            content: "NATIVE_GPU_BINARY_PLACEHOLDER_REQUIRES_DIRECTX12_GPU",
          },
          {
            path: "ShaderCache.hlsl",
            content: "// DirectX 12 GPU raytracing shader pass\nfloat4 PSMain() : SV_TARGET { return float4(0,1,1,1); }",
          },
        ],
      };

    default:
      return null;
  }
}

function mapErrorStatus(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof CloudAuthorizationError) {
    return { status: err.statusCode, code: err.code, message: err.message };
  }
  if (err instanceof OutboundSecurityError) {
    return {
      status: err.code === "SSRF_BLOCKED" || err.code === "REDIRECT_BLOCKED" ? 403 : 400,
      code: err.code,
      message: err.message,
    };
  }
  const message = err instanceof Error ? err.message : "Operation failed";
  if (message.toLowerCase().includes("zero-cost policy")) {
    return { status: 403, code: "ZERO_COST_POLICY_BLOCKED", message };
  }
  if (
    message.includes("Path traversal") ||
    message.includes("Sensitive or secret file") ||
    message.includes("SSRF") ||
    message.includes("Plaintext HTTP") ||
    message.includes("Blocked") ||
    message.includes("Private, loopback, or reserved")
  ) {
    return { status: 400, code: "SECURITY_POLICY_BLOCKED", message };
  }
  if (message.includes("not found") || message.includes("Project not found") || message.includes("Session not found")) {
    return { status: 404, code: "NOT_FOUND", message };
  }
  if (message.includes("quota") || message.includes("limit")) {
    return { status: 429, code: "QUOTA_EXCEEDED", message };
  }
  return { status: 400, code: "CLOUD_ERROR", message };
}

router.get("/overview", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getOrchestratedCloud();
  res.json({
    quotaSummary: cloud.storage.getQuotaSummary(userId),
    projects: cloud.storage.listProjects(userId),
    providers: cloud.providers.listForUser(userId),
    sessions: cloud.listSessions(userId),
    aiOrchestrator: ymsAiEngine.getStatus(userId),
  });
});

router.get("/orchestrator/status", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  getOrchestratedCloud();
  res.json({ aiOrchestrator: ymsAiEngine.getStatus(userId) });
});

router.post("/orchestrator/organize", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getOrchestratedCloud();
  try {
    const command = (req.body as { command?: string } | undefined)?.command;
    const report = await cloud.organizeSite(userId, command);
    res.json({
      report,
      aiOrchestrator: ymsAiEngine.getStatus(userId),
    });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.get("/projects", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  res.json({ projects: cloud.storage.listProjects(userId) });
});

router.post("/projects", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();

  try {
    const body = (req.body ?? {}) as {
      name?: string;
      category?: ProjectCategory;
      sourceType?: "upload" | "url" | "template";
      sourceUrl?: string;
      description?: string;
      files?: IncomingFilePayload[];
      templateId?: string;
    };

    const template = body.templateId ? getTemplateFiles(body.templateId) : null;
    if (body.templateId && !template) {
      res.status(400).json({ error: `Unknown templateId: ${body.templateId}` });
      return;
    }

    const sourceType =
      body.sourceType ?? (template ? "template" : body.sourceUrl ? "url" : "upload");

    const project = await cloud.createProject({
      ownerUserId: userId,
      name: body.name?.trim() || template?.name || "مشروع سحابي جديد",
      category: body.category ?? template?.category,
      sourceType,
      sourceUrl: body.sourceUrl ?? null,
      description: body.description ?? template?.description ?? "",
      files: body.files?.length ? body.files : template?.files,
    });

    res.status(201).json({ project });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.get("/projects/:id", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const project = cloud.storage.getProject(userId, String(req.params.id));
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({
    project,
    files: cloud.storage.listProjectFiles(userId, project.id),
    snapshots: cloud.storage.listSnapshots(userId, project.id),
  });
});

router.delete("/projects/:id", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const ok = cloud.storage.deleteProject(userId, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ deleted: true });
});

router.post("/projects/:id/analyze", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const project = cloud.reanalyzeProject(userId, String(req.params.id));
    res.json({ project });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.get("/projects/:id/files", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const project = cloud.storage.getProject(userId, String(req.params.id));
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ files: cloud.storage.listProjectFiles(userId, project.id) });
});

router.post("/projects/:id/files", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const projectId = String(req.params.id);
  const project = cloud.storage.getProject(userId, projectId);
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  try {
    const incoming = ((req.body as { files?: IncomingFilePayload[] })?.files ??
      []) as IncomingFilePayload[];
    if (!Array.isArray(incoming) || incoming.length === 0) {
      res.status(400).json({ error: "files array is required" });
      return;
    }
    const files = cloud.storage.writeProjectFiles(userId, projectId, incoming);
    const updated = cloud.reanalyzeProject(userId, projectId);
    res.json({ project: updated, files });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.delete("/projects/:id/files", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const projectId = String(req.params.id);
  const relPath =
    (typeof req.query.path === "string" ? req.query.path : undefined) ??
    (req.body as { path?: string } | undefined)?.path;
  if (!relPath) {
    res.status(400).json({ error: "File path is required" });
    return;
  }
  try {
    const deleted = cloud.storage.deleteProjectFile(userId, projectId, relPath);
    if (!deleted) {
      res.status(404).json({ error: "File or project not found" });
      return;
    }
    const updated = cloud.reanalyzeProject(userId, projectId);
    res.json({
      project: updated,
      files: cloud.storage.listProjectFiles(userId, projectId),
    });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.get("/projects/:id/snapshots", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const project = cloud.storage.getProject(userId, String(req.params.id));
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ snapshots: cloud.storage.listSnapshots(userId, project.id) });
});

router.post("/projects/:id/snapshots", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const label = (req.body as { label?: string } | undefined)?.label ?? "Manual snapshot";
    const snapshot = cloud.storage.createSnapshot(
      userId,
      String(req.params.id),
      label,
      "manual",
    );
    res.status(201).json({ snapshot });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post(
  "/projects/:id/snapshots/:snapshotId/restore",
  (req: Request, res: Response) => {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const cloud = getCloudPlatform();
    try {
      const snapshot = cloud.storage.restoreSnapshot(
        userId,
        String(req.params.id),
        String(req.params.snapshotId),
      );
      const project = cloud.reanalyzeProject(userId, String(req.params.id));
      res.json({ project, snapshot });
    } catch (err) {
      const mapped = mapErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  },
);

router.delete("/projects/:id/temp", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const projectId = String(req.params.id);
  const project = cloud.storage.getProject(userId, projectId);
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const freedBytes = cloud.storage.cleanTempFiles(userId, projectId);
  res.json({
    freedBytes,
    project: cloud.storage.getProject(userId, projectId),
  });
});

router.get("/providers", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  res.json({ providers: cloud.providers.listForUser(userId) });
});

router.post("/providers", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const body = (req.body ?? {}) as {
      name?: string;
      providerVendor?: string;
      tier?: ProviderTier;
      endpointUrl?: string;
      cpuCores?: number;
      ramMb?: number;
      gpu?: boolean;
      gpuName?: string;
      gpuVramMb?: number;
      storageMb?: number;
      quotaTotalUnits?: number;
      expiresAt?: string | null;
      capabilities?: WorkerCapability[];
    };

    if (!body.name || !body.endpointUrl || !body.tier) {
      res.status(400).json({ error: "name, tier, and endpointUrl are required" });
      return;
    }

    const provider = await cloud.providers.register({
      ownerUserId: userId,
      name: body.name,
      providerVendor: body.providerVendor ?? "Self-Hosted Free Node",
      tier: body.tier,
      endpointUrl: body.endpointUrl,
      cpuCores: body.cpuCores ?? 2,
      ramMb: body.ramMb ?? 1024,
      gpu: Boolean(body.gpu),
      gpuName: body.gpuName,
      gpuVramMb: body.gpuVramMb,
      storageMb: body.storageMb ?? 1024,
      quotaTotalUnits: body.quotaTotalUnits ?? 100,
      expiresAt: body.expiresAt ?? null,
      capabilities: body.capabilities ?? ["node-runtime", "static-analysis"],
    });
    res.status(201).json({ provider });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/providers/:id/probe", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const provider = await cloud.providers.probe(userId, String(req.params.id));
    res.json({ provider });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.delete("/providers/:id", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    cloud.providers.remove(userId, String(req.params.id));
    res.json({ deleted: true });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/projects/:id/schedule", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getOrchestratedCloud();
  try {
    const decision = await cloud.scheduleProjectAsync(userId, String(req.params.id));
    res.json({ decision });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/projects/:id/launch", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getOrchestratedCloud();
  try {
    const session = await cloud.launchProject(
      userId,
      String(req.params.id),
      "/api/cloud",
    );
    res.status(201).json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.get("/sessions", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  res.json({ sessions: cloud.listSessions(userId) });
});

router.get("/sessions/:id", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const session = cloud.getSession(userId, String(req.params.id));
  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }
  res.json({ session });
});

router.post("/sessions/:id/heartbeat", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const body = (req.body ?? {}) as {
      userTouched?: boolean;
      activeBackgroundJob?: boolean;
    };
    const session = cloud.recordHeartbeat(userId, String(req.params.id), body);
    res.json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/sessions/:id/pause", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const session = cloud.pauseSession(userId, String(req.params.id));
    res.json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/sessions/:id/resume", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const session = cloud.resumeSession(userId, String(req.params.id));
    res.json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/sessions/:id/stop", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const session = cloud.stopSession(userId, String(req.params.id));
    res.json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/sessions/:id/failover", (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    const session = cloud.triggerFailover(userId, String(req.params.id), reason);
    res.json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

router.post("/v1/dispatch", async (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  try {
    const body = (req.body ?? {}) as {
      projectId?: string;
      action?: "analyze" | "schedule" | "launch";
    };
    if (!body.projectId) {
      res.status(400).json({ error: "projectId is required" });
      return;
    }
    const action = body.action ?? "launch";
    if (action === "analyze") {
      res.json({ project: cloud.reanalyzeProject(userId, body.projectId) });
      return;
    }
    if (action === "schedule") {
      res.json({ decision: cloud.scheduleProject(userId, body.projectId) });
      return;
    }
    const session = await cloud.launchProject(userId, body.projectId, "/api/cloud");
    res.status(201).json({ session });
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

// Isolated static preview server for web/HTML5 sandboxed projects
router.get(/^\/preview\/([^/]+)\/(.*)$/, (req: Request, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const cloud = getCloudPlatform();
  const projectId = decodeURIComponent(req.params[0] ?? "");
  const rawRelPath = decodeURIComponent(req.params[1] || "index.html");

  try {
    const buf = cloud.storage.readProjectFileBuffer(userId, projectId, rawRelPath);
    if (!buf) {
      res.status(404).send("Preview file not found");
      return;
    }
    const ext = path.extname(rawRelPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader(
      "Content-Security-Policy",
      "sandbox allow-scripts; default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; img-src * data: blob:; connect-src 'none'; frame-ancestors 'self';",
    );
    res.send(buf);
  } catch (err) {
    const mapped = mapErrorStatus(err);
    res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
  }
});

export default router;
