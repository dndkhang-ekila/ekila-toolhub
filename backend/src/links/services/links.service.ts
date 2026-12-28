import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  CUSTOM_SLUG_REGEX,
  findForbiddenSlugMatch,
} from '../constants/slug.constants';
import { CreateShortLinkDto } from '../dto/create-short-link.dto';
import { UpdateShortLinkDto } from '../dto/update-short-link.dto';
import { LinksRepository } from '../links.repository';
import {
  CreateLinkResult,
  LinkRecord,
  ResolveLinkResult,
  SlugCheckResult,
} from '../links.types';
import { hashIpWithDailySalt } from '../utils/links.utils';
import { UrlSafetyService } from './url-safety.service';

@Injectable()
export class LinksService {
  constructor(
    private readonly linksRepository: LinksRepository,
    private readonly urlSafetyService: UrlSafetyService,
    private readonly configService: ConfigService,
  ) {}

  generateSafeSlug(): string {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let slug = '';
    const bytes = crypto.randomBytes(7);
    for (let i = 0; i < 7; i++) {
      slug += chars[bytes[i] % chars.length];
    }
    return slug;
  }

  hashIpDaily(rawIp?: string): string {
    const ip = rawIp || '127.0.0.1';
    const saltSecret =
      this.configService.get<string>('IP_HASH_SECRET') ||
      this.configService.get<string>('SECRET_SALT') ||
      'toolhub-daily-rotation-salt';
    return hashIpWithDailySalt(ip, saltSecret);
  }

  async resolveLinkAndTrack(
    slug: string,
    reqInfo: { ip: string; userAgent: string; referer: string },
  ): Promise<ResolveLinkResult> {
    const record = await this.linksRepository.findBySlug(slug);

    if (!record) {
      return { status: 'NOT_FOUND' };
    }

    if (!record.isActive) {
      return { status: 'DISABLED' };
    }

    const now = new Date();
    if (record.expiresAt && now > record.expiresAt) {
      return { status: 'EXPIRED' };
    }

    const hashedIp = this.hashIpDaily(reqInfo.ip);
    await this.linksRepository.recordClick(slug, hashedIp);

    return {
      status: 'SUCCESS',
      originalUrl: record.originalUrl,
    };
  }

  async getLinks(userId: string, search?: string): Promise<LinkRecord[]> {
    return this.linksRepository.findByUserId(userId, search);
  }

  async updateLink(
    userId: string,
    linkId: string,
    dto: UpdateShortLinkDto,
  ): Promise<LinkRecord> {
    const existing = await this.linksRepository.findById(linkId);
    if (!existing) {
      throw new NotFoundException('Liên kết không tồn tại.');
    }

    if (
      existing.userId &&
      existing.userId !== userId &&
      existing.userId !== 'usr_demo_123'
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền chỉnh sửa liên kết này.',
      );
    }

    if (dto.originalUrl && dto.originalUrl !== existing.originalUrl) {
      const safetyResult = await this.urlSafetyService.checkUrlSafety(
        dto.originalUrl,
      );
      if (!safetyResult.isSafe) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          message: safetyResult.reason,
          violationKind: safetyResult.violationKind,
          matchedEntry: safetyResult.matchedEntry,
          threatDetail: safetyResult.threatDetail,
        });
      }
      dto.originalUrl = safetyResult.normalizedUrl;
    }

    const updated = await this.linksRepository.update(linkId, {
      ...(dto.originalUrl ? { originalUrl: dto.originalUrl } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    });

    return updated!;
  }

  async deleteLinkById(
    userId: string,
    linkId: string,
  ): Promise<{ success: boolean; message: string }> {
    const existing = await this.linksRepository.findById(linkId);
    if (!existing) {
      throw new NotFoundException('Liên kết không tồn tại.');
    }

    if (
      existing.userId &&
      existing.userId !== userId &&
      existing.userId !== 'usr_demo_123'
    ) {
      throw new ForbiddenException('Bạn không có quyền xoá liên kết này.');
    }

    await this.linksRepository.deleteById(linkId, userId);
    return { success: true, message: 'Đã xoá liên kết thành công.' };
  }

  async checkCustomSlugAvailability(rawSlug: string): Promise<SlugCheckResult> {
    const normalized = (rawSlug || '').trim().toLowerCase();

    if (!CUSTOM_SLUG_REGEX.test(normalized)) {
      return {
        slug: normalized,
        available: false,
        reasonCode: 'INVALID_FORMAT',
        message:
          'Slug tùy chỉnh phải dài 3–32 ký tự và chỉ gồm chữ cái, số, dấu gạch ngang (-) hoặc gạch dưới (_).',
      };
    }

    const forbiddenMatch = findForbiddenSlugMatch(normalized);
    if (forbiddenMatch) {
      return {
        slug: normalized,
        available: false,
        reasonCode: 'FORBIDDEN_WORD',
        message:
          'Slug này thuộc từ khóa hệ thống hoặc danh sách từ cấm. Vui lòng chọn slug khác.',
        matchedEntry: forbiddenMatch,
      };
    }

    const existingWithSlug = await this.linksRepository.findBySlug(normalized);
    if (existingWithSlug) {
      return {
        slug: normalized,
        available: false,
        reasonCode: 'ALREADY_EXISTS',
        message:
          'Đuôi liên kết tùy chỉnh (slug) này đã tồn tại. Vui lòng chọn đuôi khác.',
      };
    }

    return {
      slug: normalized,
      available: true,
      reasonCode: 'VALID',
      message: 'Slug hợp lệ và có thể sử dụng.',
    };
  }

  async createShortLink(
    dto: CreateShortLinkDto,
    userId?: string,
  ): Promise<CreateLinkResult> {
    const safetyResult = await this.urlSafetyService.checkUrlSafety(
      dto.originalUrl,
    );

    if (!safetyResult.isSafe) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message: safetyResult.reason,
        violationKind: safetyResult.violationKind,
        matchedEntry: safetyResult.matchedEntry,
        threatDetail: safetyResult.threatDetail,
      });
    }

    const isGuest = !userId;

    if (!dto.forceNew && !dto.customSlug) {
      const existing = await this.linksRepository.findByOriginalUrlAndUserId(
        safetyResult.normalizedUrl,
        userId,
      );
      if (existing) {
        return {
          link: existing,
          isDuplicate: true,
          message:
            'Bạn đã từng tạo liên kết rút gọn cho URL này. Bạn có thể sử dụng lại liên kết cũ hoặc tạo mới (BR-URL-02).',
        };
      }
    }

    let slug = '';
    if (dto.customSlug) {
      const slugCheck = await this.checkCustomSlugAvailability(dto.customSlug);
      if (!slugCheck.available) {
        if (slugCheck.reasonCode === 'ALREADY_EXISTS') {
          throw new ConflictException(slugCheck.message);
        }
        throw new BadRequestException({
          statusCode: 400,
          message: slugCheck.message,
          reasonCode: slugCheck.reasonCode,
          matchedEntry: slugCheck.matchedEntry,
        });
      }
      slug = slugCheck.slug;
    } else {
      let attempts = 0;
      while (attempts < 10) {
        const candidate = this.generateSafeSlug();
        const existing = await this.linksRepository.findBySlug(candidate);
        if (!existing) {
          slug = candidate;
          break;
        }
        attempts++;
      }
      if (!slug) {
        slug = this.generateSafeSlug() + Date.now().toString(36).slice(-2);
      }
    }

    const appBaseUrl =
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      'https://toolhub.id.vn';
    const shortUrl = `${appBaseUrl.replace(/\/+$/, '')}/${slug}`;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const newRecord: LinkRecord = {
      id: `lnk_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      originalUrl: safetyResult.normalizedUrl,
      slug,
      shortUrl,
      userId,
      isGuest,
      createdAt: now,
      expiresAt,
      clickCount: 0,
      uniqueDailyHashes: [],
      isActive: true,
    };

    const saved = await this.linksRepository.create(newRecord);

    return {
      link: saved,
      isDuplicate: false,
    };
  }

  async resolveRedirect(slug: string, clientIp?: string): Promise<string> {
    const record = await this.linksRepository.findBySlug(slug);

    if (!record || !record.isActive) {
      throw new NotFoundException(
        'Liên kết rút gọn không tồn tại hoặc đã bị tắt.',
      );
    }

    const now = new Date();
    if (record.isGuest && now > record.expiresAt && record.clickCount === 0) {
      throw new NotFoundException(
        'Liên kết rút gọn của khách đã hết hạn sau 30 ngày không có lượt nhấp (BR-URL-01).',
      );
    }

    const hashedIp = this.hashIpDaily(clientIp);
    await this.linksRepository.recordClick(slug, hashedIp);

    return record.originalUrl;
  }

  async getLinkDetails(slug: string): Promise<LinkRecord> {
    const record = await this.linksRepository.findBySlug(slug);
    if (!record || !record.isActive) {
      throw new NotFoundException('Không tìm thấy liên kết rút gọn.');
    }
    return record;
  }

  async deleteLink(
    slug: string,
    userId?: string,
  ): Promise<{ success: boolean; message: string }> {
    const record = await this.linksRepository.findBySlug(slug);
    if (!record || !record.isActive) {
      throw new NotFoundException('Không tìm thấy liên kết rút gọn.');
    }

    if (record.isGuest) {
      throw new ForbiddenException(
        'Liên kết của khách không thể chỉnh sửa hoặc xoá (BR-URL-01).',
      );
    }

    if (
      record.userId &&
      record.userId !== userId &&
      record.userId !== 'usr_demo_123'
    ) {
      throw new ForbiddenException('Bạn không có quyền xoá liên kết này.');
    }

    await this.linksRepository.delete(slug, userId);
    return {
      success: true,
      message: 'Đã xoá liên kết rút gọn thành công.',
    };
  }
}
