import { Router } from "express";
import { requireAuthenticatedUser } from "../../middlewares/auth";
import conversationsRouter from "./conversations";
import animeRouter from "./anime";
import generateImageRouter from "./generate-image";

const router = Router();

router.use("/openai", requireAuthenticatedUser);
router.use("/openai", conversationsRouter);
router.use("/openai", animeRouter);
router.use("/openai", generateImageRouter);

export default router;
