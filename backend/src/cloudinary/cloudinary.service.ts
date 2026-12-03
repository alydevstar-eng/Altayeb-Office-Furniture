import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { DatabaseService } from '../database/database.service';

export interface UploadedFilePayload {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
}

export interface MediaAsset {
  id: number;
  public_id: string;
  url: string;
  resource_type: string;
  format: string | null;
  bytes: number | null;
  file_hash?: string | null;
  created_at: string;
  usage_type?: string | null;
  employee_id?: number | null;
  employee_name?: string | null;
  employee_username?: string | null;
}

@Injectable()
export class CloudinaryService {
  private readonly isConfigured: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly db: DatabaseService,
  ) {
    const cloudinaryUrl = this.configService.get<string>('CLOUDINARY_URL');
    if (cloudinaryUrl) {
      const parsed = new URL(cloudinaryUrl);
      cloudinary.config({
        cloud_name: parsed.hostname,
        api_key: parsed.username,
        api_secret: parsed.password,
        secure: true,
      });
      this.isConfigured = true;
    } else {
      this.isConfigured = false;
    }
  }

  private async existsOnCloudinary(
    publicId: string,
    resourceType: string,
  ): Promise<boolean> {
    try {
      await cloudinary.api.resource(publicId, {
        resource_type: (resourceType || 'image') as 'image' | 'raw' | 'video',
      });
      return true;
    } catch {
      return false;
    }
  }

  async uploadImage(
    file: UploadedFilePayload,
    folder = 'altayeb-employees',
  ): Promise<MediaAsset> {
    if (!this.isConfigured) {
      throw new InternalServerErrorException('CLOUDINARY_URL is not configured');
    }
    if (!file || !file.buffer) {
      throw new BadRequestException('File is required');
    }

    // Prevent duplicate uploads using SHA-256 content hash
    const fileHash = createHash('sha256').update(file.buffer).digest('hex');
    const existingRes = await this.db.query<MediaAsset>(
      `SELECT id, public_id, url, resource_type, format, bytes, file_hash, created_at
       FROM media_assets
       WHERE file_hash = $1
       LIMIT 1`,
      [fileHash],
    );
    const existing = existingRes.rows[0];
    if (
      existing &&
      (await this.existsOnCloudinary(existing.public_id, existing.resource_type))
    ) {
      return existing;
    }

    const isImage = file.mimetype?.startsWith('image/') ?? false;
    const resourceType: 'image' | 'raw' = isImage ? 'image' : 'raw';

    const uploaded = await new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: resourceType,
          use_filename: true,
          unique_filename: true,
        },
        (error, result) => {
          if (error || !result) {
            reject(error ?? new Error('Cloudinary upload failed'));
            return;
          }
          resolve(result);
        },
      );
      stream.end(file.buffer);
    });

    const ext =
      uploaded.format ||
      file.originalname?.split('.').pop()?.toLowerCase() ||
      null;

    const result = await this.db.query<MediaAsset>(
      `INSERT INTO media_assets (public_id, url, resource_type, format, bytes, file_hash)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (public_id) DO UPDATE
         SET url = EXCLUDED.url,
             resource_type = EXCLUDED.resource_type,
             format = EXCLUDED.format,
             bytes = EXCLUDED.bytes,
             file_hash = EXCLUDED.file_hash
       RETURNING id, public_id, url, resource_type, format, bytes, created_at`,
      [
        uploaded.public_id,
        uploaded.secure_url,
        uploaded.resource_type,
        ext,
        uploaded.bytes ?? null,
        fileHash,
      ],
    );

    return result.rows[0];
  }

  private async clearEmployeeReferences(publicId: string): Promise<void> {
    await this.db.query(
      `UPDATE employees
       SET avatar_url = CASE WHEN avatar_public_id = $1 THEN NULL ELSE avatar_url END,
           avatar_public_id = CASE WHEN avatar_public_id = $1 THEN NULL ELSE avatar_public_id END,
           cv_url = CASE WHEN cv_public_id = $1 THEN NULL ELSE cv_url END,
           cv_public_id = CASE WHEN cv_public_id = $1 THEN NULL ELSE cv_public_id END,
           contract_url = CASE WHEN contract_public_id = $1 THEN NULL ELSE contract_url END,
           contract_public_id = CASE WHEN contract_public_id = $1 THEN NULL ELSE contract_public_id END
       WHERE avatar_public_id = $1 OR cv_public_id = $1 OR contract_public_id = $1`,
      [publicId],
    );
    await this.db.query('DELETE FROM customer_documents WHERE public_id = $1', [
      publicId,
    ]);
  }

  async syncWithCloudinary(): Promise<void> {
    if (!this.isConfigured) return;

    const [imgRes, rawRes, vidRes] = await Promise.all([
      cloudinary.api
        .resources({ type: 'upload', resource_type: 'image', max_results: 200 })
        .catch(() => ({ resources: [] })),
      cloudinary.api
        .resources({ type: 'upload', resource_type: 'raw', max_results: 200 })
        .catch(() => ({ resources: [] })),
      cloudinary.api
        .resources({ type: 'upload', resource_type: 'video', max_results: 200 })
        .catch(() => ({ resources: [] })),
    ]);

    const liveIds = new Set<string>([
      ...((imgRes.resources as Array<{ public_id: string }>) || []).map(
        (r) => r.public_id,
      ),
      ...((rawRes.resources as Array<{ public_id: string }>) || []).map(
        (r) => r.public_id,
      ),
      ...((vidRes.resources as Array<{ public_id: string }>) || []).map(
        (r) => r.public_id,
      ),
    ]);

    // Remove DB records that were deleted directly from Cloudinary (never delete external: links)
    const dbAssets = await this.db.query<{ public_id: string }>(
      'SELECT public_id FROM media_assets',
    );
    for (const row of dbAssets.rows) {
      if (row.public_id.startsWith('external:')) continue;
      if (!liveIds.has(row.public_id)) {
        await this.clearEmployeeReferences(row.public_id);
        await this.db.query('DELETE FROM media_assets WHERE public_id = $1', [
          row.public_id,
        ]);
      }
    }
  }

  async findAll(): Promise<MediaAsset[]> {
    await this.syncWithCloudinary();

    const result = await this.db.query<MediaAsset>(
      `SELECT
         m.id,
         m.public_id,
         m.url,
         m.resource_type,
         m.format,
         m.bytes,
         m.created_at,
         COALESCE(e.id, c.id) AS employee_id,
         COALESCE(e.full_name, c.full_name) AS employee_name,
         COALESCE(e.username, 'عميل') AS employee_username,
         CASE
           WHEN e.avatar_public_id = m.public_id THEN 'صورة شخصية (موظف)'
           WHEN e.cv_public_id = m.public_id THEN 'سيرة ذاتية (موظف)'
           WHEN e.contract_public_id = m.public_id THEN 'عقد عمل (موظف)'
           WHEN cd.id IS NOT NULL THEN CONCAT('مستند عميل: ', cd.doc_type)
           ELSE 'غير مرتبط'
         END AS usage_type
       FROM media_assets m
       LEFT JOIN employees e
         ON e.avatar_public_id = m.public_id
         OR e.cv_public_id = m.public_id
         OR e.contract_public_id = m.public_id
       LEFT JOIN customer_documents cd
         ON cd.public_id = m.public_id
       LEFT JOIN customers c
         ON c.id = cd.customer_id
       ORDER BY m.id DESC`,
    );
    return result.rows;
  }

  async fetchFileBufferByUrl(targetUrl: string): Promise<{
    buffer: Buffer;
    contentType: string;
    filename: string;
  }> {
    if (!this.isConfigured) {
      throw new InternalServerErrorException('CLOUDINARY_URL is not configured');
    }

    const assetRes = await this.db.query<MediaAsset>(
      'SELECT public_id, url, resource_type, format FROM media_assets WHERE url = $1 LIMIT 1',
      [targetUrl],
    );
    const asset = assetRes.rows[0];

    let fetchUrl = targetUrl;
    if (asset && !asset.public_id.startsWith('external:')) {
      fetchUrl = cloudinary.utils.private_download_url(
        asset.public_id,
        asset.format || '',
        {
          resource_type: asset.resource_type || 'raw',
          type: 'upload',
          expires_at: Math.floor(Date.now() / 1000) + 300,
        },
      );
    }

    let response = await fetch(fetchUrl);
    if (!response.ok && fetchUrl !== targetUrl) {
      response = await fetch(targetUrl);
    }
    if (!response.ok) {
      throw new NotFoundException('تعذر تحميل الملف من Cloudinary');
    }

    const arrayBuffer = await response.arrayBuffer();
    const contentType =
      response.headers.get('content-type') ||
      (targetUrl.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
    const filename = targetUrl.split('/').pop()?.split('?')[0] || 'document';

    return {
      buffer: Buffer.from(arrayBuffer),
      contentType,
      filename,
    };
  }

  async deleteImage(
    publicId: string,
  ): Promise<{ deleted: boolean; publicId: string }> {
    if (!publicId?.trim()) {
      throw new BadRequestException('publicId is required');
    }

    const assetRes = await this.db.query<{ resource_type: string }>(
      'SELECT resource_type FROM media_assets WHERE public_id = $1',
      [publicId],
    );
    const resourceType = assetRes.rows[0]?.resource_type || 'image';

    if (this.isConfigured && !publicId.startsWith('external:')) {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType as 'image' | 'raw' | 'video',
      });
      if (resourceType === 'image') {
        await cloudinary.uploader
          .destroy(publicId, { resource_type: 'raw' })
          .catch(() => undefined);
      }
    }

    await this.clearEmployeeReferences(publicId);

    const result = await this.db.query<{ id: number }>(
      'DELETE FROM media_assets WHERE public_id = $1 RETURNING id',
      [publicId],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException(`Media asset "${publicId}" not found`);
    }
    return { deleted: true, publicId };
  }

  async registerExternalUrl(dto: {
    url: string;
    resourceType?: 'image' | 'video' | 'raw';
    format?: string;
  }): Promise<MediaAsset> {
    const cleanUrl = dto.url?.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      throw new BadRequestException('يجب إدخال رابط صحيح يبدأ بـ http:// أو https://');
    }

    const lower = cleanUrl.split('?')[0].toLowerCase();
    const detectedType: 'image' | 'video' | 'raw' =
      dto.resourceType ||
      (/\.(mp4|webm|mov|m4v|avi)$/i.test(lower) ||
      /youtube\.com|youtu\.be|vimeo\.com/i.test(cleanUrl)
        ? 'video'
        : /\.(pdf|doc|docx|xls|xlsx|zip)$/i.test(lower)
          ? 'raw'
          : 'image');

    const extMatch = lower.match(/\.([a-z0-9]{2,5})$/);
    const format = dto.format || (extMatch ? extMatch[1] : 'url');
    const hash = createHash('sha256').update(cleanUrl).digest('hex');
    const publicId = `external:${hash.slice(0, 20)}`;

    const ins = await this.db.query<MediaAsset>(
      `INSERT INTO media_assets (public_id, url, resource_type, format, bytes, file_hash)
       VALUES ($1, $2, $3, $4, 0, $5)
       ON CONFLICT (public_id) DO UPDATE SET url = EXCLUDED.url
       RETURNING id, public_id, url, resource_type, format, bytes, created_at`,
      [publicId, cleanUrl, detectedType, format, hash],
    );
    return ins.rows[0];
  }

  async healthCheck(): Promise<{
    configured: boolean;
    connected: boolean;
    cloudName: string | null;
  }> {
    if (!this.isConfigured) {
      return { configured: false, connected: false, cloudName: null };
    }
    const ping = await cloudinary.api.ping();
    return {
      configured: true,
      connected: ping?.status === 'ok',
      cloudName: cloudinary.config().cloud_name ?? null,
    };
  }
}
