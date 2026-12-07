import { Router } from "express";
import { z } from "zod";
import { supabaseAdmin } from "../lib/supabaseAdmin.js";
import { parse } from "../middleware/common.js";

export const legalRouter = Router();

const articleQuery = z.object({
  law_number: z.string().trim().min(1).max(20),
  law_year: z.coerce.number().int().min(1800).max(2100),
  article: z.string().trim().min(1).max(30),
});

interface ArticleRow {
  legal_source_id: string;
  title: string;
  article_number: string;
  content: string;
  status: string;
  effective_from: string | null;
  source_page: number | null;
}

/**
 * GET /api/legal/article?law_number=&law_year=&article=
 * Exact article look-up in the legal library (FR-G8). Returns the article text and
 * source, or found = false. Never fills a gap: no search, no model, no guess.
 */
legalRouter.get("/article", async (req, res) => {
  const q = parse(articleQuery, req.query);
  const { data, error } = await supabaseAdmin().rpc("find_legal_article", {
    p_law_number: q.law_number,
    p_law_year: q.law_year,
    p_article: q.article,
  });
  if (error) throw error;
  const articles = (data ?? []) as ArticleRow[];
  res.json({ found: articles.length > 0, articles });
});
