import { createHash } from 'node:crypto';
import { Controller, Get, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Database } from '@swolo/platform';
import { Public } from '../common/http/decorators.js';

@Controller('v1')
export class TaxonomyController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Public()
  @Get('taxonomy')
  async taxonomy(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.database.query<{
      id: string;
      parent_id: string | null;
      node_type: string;
      slug: string;
      name: string;
      path: string;
      icon_key: string | null;
      sort_order: number;
      is_active: boolean;
    }>(
      `SELECT n.id, n.parent_id, n.node_type, n.slug::text AS slug,
              COALESCE(t.name, n.slug::text) AS name, n.path, n.icon_key,
              n.sort_order, n.is_active
         FROM activity_node n
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
        ORDER BY n.path, n.sort_order`,
    );
    const version = createHash('sha256')
      .update(JSON.stringify(result.rows))
      .digest('hex')
      .slice(0, 16);
    const etag = `"taxonomy-${version}"`;
    response.setHeader('ETag', etag);
    response.setHeader('Cache-Control', 'public, max-age=3600');
    if (request.header('if-none-match') === etag) {
      response.status(304);
      return;
    }
    return {
      version,
      data: result.rows.map((row) => ({
        id: row.id,
        parent_id: row.parent_id,
        node_type: row.node_type,
        slug: row.slug,
        name: row.name,
        path: row.path,
        icon_key: row.icon_key,
        sort_order: row.sort_order,
        is_active: row.is_active,
        redirected_from: null,
      })),
    };
  }
}
