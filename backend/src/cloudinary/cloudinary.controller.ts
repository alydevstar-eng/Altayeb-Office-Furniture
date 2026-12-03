import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { Roles, RolesGuard } from '../auth/roles.guard';
import {
  CloudinaryService,
  type MediaAsset,
  type UploadedFilePayload,
} from './cloudinary.service';

@Controller('api/media')
export class CloudinaryController {
  constructor(private readonly cloudinaryService: CloudinaryService) {}

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  @Get()
  findAll(): Promise<MediaAsset[]> {
    return this.cloudinaryService.findAll();
  }

  @Get('view')
  async viewFile(@Query('url') url: string, @Res() res: Response) {
    if (!url?.trim()) {
      throw new BadRequestException('url is required');
    }
    const { buffer, contentType, filename } =
      await this.cloudinaryService.fetchFileBufferByUrl(url);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @UseGuards(AuthGuard)
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  upload(@UploadedFile() file: UploadedFilePayload): Promise<MediaAsset> {
    return this.cloudinaryService.uploadImage(file, 'altayeb-employees');
  }

  @UseGuards(AuthGuard)
  @Post('external')
  registerExternal(
    @Body()
    body: {
      url: string;
      resourceType?: 'image' | 'video' | 'raw';
      format?: string;
    },
  ): Promise<MediaAsset> {
    return this.cloudinaryService.registerExternalUrl(body);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  @Delete()
  remove(
    @Query('publicId') publicId: string,
  ): Promise<{ deleted: boolean; publicId: string }> {
    return this.cloudinaryService.deleteImage(publicId);
  }
}
