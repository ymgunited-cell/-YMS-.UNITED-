import type {
  ProjectAnalysis,
  ProjectCategory,
  StoredFileEntry,
} from "./types.js";

export interface AnalyzeInput {
  preferredCategory?: ProjectCategory;
  sourceType: "upload" | "url" | "template";
  sourceUrl?: string | null;
  files: StoredFileEntry[];
  fileContents?: Record<string, string>;
}

export class ProjectAnalyzer {
  analyze(input: AnalyzeInput): ProjectAnalysis {
    const paths = input.files.map((f) => f.path.toLowerCase());
    const totalBytes = input.files.reduce((sum, f) => sum + f.sizeBytes, 0);
    const fileCount = input.files.length;
    const warnings: string[] = [];

    const hasHtml = paths.some((p) => p.endsWith(".html") || p.endsWith(".htm"));
    const hasPackageJson = paths.some((p) => p.endsWith("package.json"));
    const hasPython = paths.some(
      (p) => p.endsWith(".py") || p.endsWith("requirements.txt"),
    );
    const has3dOrNativeGame = paths.some(
      (p) =>
        p.endsWith(".exe") ||
        p.endsWith(".apk") ||
        p.endsWith(".unity3d") ||
        p.endsWith(".pak") ||
        p.endsWith(".uproject") ||
        p.endsWith(".blend"),
    );
    const hasAiMarkers = paths.some(
      (p) =>
        p.endsWith(".onnx") ||
        p.endsWith(".safetensors") ||
        p.endsWith(".gguf") ||
        p.includes("inference") ||
        p.includes("pipeline.json") ||
        p.includes("tasks.json"),
    );

    const combinedText = Object.values(input.fileContents ?? {})
      .join("\n")
      .toLowerCase();
    const looksLikeHtml5Game =
      hasHtml &&
      (combinedText.includes("<canvas") ||
        combinedText.includes("requestanimationframe") ||
        combinedText.includes("phaser") ||
        combinedText.includes("three") ||
        paths.some((p) => p.includes("game")));

    let detectedCategory: ProjectCategory = input.preferredCategory ?? "web";
    if (!input.preferredCategory) {
      if (has3dOrNativeGame || looksLikeHtml5Game) {
        detectedCategory = "game";
      } else if (hasAiMarkers || hasPython) {
        detectedCategory = "ai";
      } else if (hasPackageJson && !hasHtml) {
        detectedCategory = "application";
      } else {
        detectedCategory = "web";
      }
    }

    const entrypoint =
      input.files.find((f) => f.path.toLowerCase() === "index.html")?.path ??
      input.files.find((f) => f.path.toLowerCase().endsWith(".html"))?.path ??
      input.files[0]?.path ??
      null;

    if (has3dOrNativeGame) {
      warnings.push(
        "Detected native/3D game binaries. Requires an external GPU streaming worker registered in YMS Cloud Provider Pool.",
      );
      return {
        detectedCategory: "game",
        runtimeLabel: "Native / 3D Game Runtime",
        fileCount,
        totalBytes,
        estimatedCpuCores: 4,
        estimatedRamMb: 4096,
        gpuRequired: true,
        estimatedGpuVramMb: 4096,
        estimatedStorageMb: Math.max(256, Math.ceil(totalBytes / (1024 * 1024))),
        splitable: false,
        splitReason:
          "Interactive 3D game rendering cannot split GPU/VRAM across separate free CPU servers.",
        recommendedStreamMode: "gpu-stream",
        entrypoint,
        warnings,
        analyzedAt: new Date().toISOString(),
      };
    }

    if (detectedCategory === "game" && hasHtml) {
      return {
        detectedCategory: "game",
        runtimeLabel: "HTML5 / WebGL Browser Game",
        fileCount,
        totalBytes,
        estimatedCpuCores: 1,
        estimatedRamMb: 128,
        gpuRequired: false,
        estimatedGpuVramMb: 0,
        estimatedStorageMb: Math.max(16, Math.ceil(totalBytes / (1024 * 1024))),
        splitable: false,
        splitReason:
          "Browser-native HTML5 game runs directly inside an isolated sandbox with low latency.",
        recommendedStreamMode: "iframe-sandbox",
        entrypoint,
        warnings,
        analyzedAt: new Date().toISOString(),
      };
    }

    if (detectedCategory === "ai") {
      const hasMultiTasks =
        combinedText.includes("subtasks") ||
        combinedText.includes("pipeline") ||
        fileCount >= 3 ||
        hasAiMarkers;
      const needsGpu =
        paths.some((p) => p.endsWith(".gguf") || p.endsWith(".safetensors")) ||
        combinedText.includes("cuda") ||
        combinedText.includes("vram");
      if (needsGpu) {
        warnings.push(
          "Model weights or CUDA detected. Requires a free/self-hosted AI or GPU worker endpoint.",
        );
      }
      return {
        detectedCategory: "ai",
        runtimeLabel: needsGpu
          ? "AI Inference Workload (GPU/Local Model)"
          : "Distributed AI Analysis Pipeline",
        fileCount,
        totalBytes,
        estimatedCpuCores: needsGpu ? 4 : 2,
        estimatedRamMb: needsGpu ? 4096 : 1024,
        gpuRequired: needsGpu,
        estimatedGpuVramMb: needsGpu ? 4096 : 0,
        estimatedStorageMb: Math.max(64, Math.ceil(totalBytes / (1024 * 1024))),
        splitable: hasMultiTasks && !needsGpu,
        splitReason:
          hasMultiTasks && !needsGpu
            ? "Independent AI analysis/validation subtasks can be distributed across available free workers."
            : "Single-model inference runs on one dedicated worker to avoid data-transfer overhead.",
        recommendedStreamMode:
          hasMultiTasks && !needsGpu ? "multi-worker-dag" : "http-worker",
        entrypoint,
        warnings,
        analyzedAt: new Date().toISOString(),
      };
    }

    if (detectedCategory === "application") {
      const isBrowserRunnable = hasHtml && !hasPython;
      if (!isBrowserRunnable) {
        warnings.push(
          "Server/desktop application requires an isolated remote HTTP worker runtime (host Node execution is disabled for security).",
        );
      }
      return {
        detectedCategory: "application",
        runtimeLabel: isBrowserRunnable
          ? "Web Application Runtime"
          : "Remote Container / HTTP Worker App",
        fileCount,
        totalBytes,
        estimatedCpuCores: isBrowserRunnable ? 1 : 2,
        estimatedRamMb: isBrowserRunnable ? 256 : 512,
        gpuRequired: false,
        estimatedGpuVramMb: 0,
        estimatedStorageMb: Math.max(32, Math.ceil(totalBytes / (1024 * 1024))),
        splitable: false,
        splitReason:
          "Stateful application runs cleanly on a single worker without multi-server overhead.",
        recommendedStreamMode: isBrowserRunnable
          ? "iframe-sandbox"
          : "http-worker",
        entrypoint,
        warnings,
        analyzedAt: new Date().toISOString(),
      };
    }

    // Default: Web project
    if (input.sourceType === "url" && input.sourceUrl) {
      return {
        detectedCategory: "web",
        runtimeLabel: "Remote Web App Preview",
        fileCount,
        totalBytes,
        estimatedCpuCores: 1,
        estimatedRamMb: 128,
        gpuRequired: false,
        estimatedGpuVramMb: 0,
        estimatedStorageMb: 16,
        splitable: false,
        splitReason:
          "Lightweight web project runs on a single static/browser worker to preserve free quotas.",
        recommendedStreamMode: "iframe-sandbox",
        entrypoint: null,
        warnings,
        analyzedAt: new Date().toISOString(),
      };
    }

    return {
      detectedCategory: "web",
      runtimeLabel: hasHtml
        ? "Static / Frontend Web Project"
        : "Workspace Web Files",
      fileCount,
      totalBytes,
      estimatedCpuCores: 1,
      estimatedRamMb: 128,
      gpuRequired: false,
      estimatedGpuVramMb: 0,
      estimatedStorageMb: Math.max(8, Math.ceil(totalBytes / (1024 * 1024))),
      splitable: false,
      splitReason:
        "Small web projects are kept on 1 worker so free server quotas are never wasted.",
      recommendedStreamMode: hasHtml ? "iframe-sandbox" : "http-worker",
      entrypoint,
      warnings,
      analyzedAt: new Date().toISOString(),
    };
  }
}
