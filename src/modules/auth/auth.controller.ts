import { Request, Response } from 'express';
import { prisma } from '@/config/db';
import { successResponse, errorResponse } from '@/utils/apiResponse';
import { hashPassword, comparePassword } from '@/utils/bcrypt';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '@/utils/jwt';
import bcrypt from 'bcrypt';

const omitPassword = (user: any) => {
  const { password_hash, refresh_token, ...userWithoutSecrets } = user;
  return userWithoutSecrets;
};

export const register = async (req: Request, res: Response) => {
  try {
    const { email, password, full_name, username } = req.body;

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { username }],
      },
    });

    if (existingUser) {
      return res.status(409).json(errorResponse('Email or username already in use', 'CONFLICT', 409));
    }

    const password_hash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email,
        username,
        password_hash,
        full_name,
      },
    });

    return res.status(201).json(successResponse(omitPassword(user)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json(errorResponse('Invalid credentials', 'UNAUTHORIZED', 401));
    }

    const isValid = await comparePassword(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json(errorResponse('Invalid credentials', 'UNAUTHORIZED', 401));
    }

    const payload = { id: user.id, email: user.email, role: user.role };
    const accessToken = generateAccessToken(payload);
    const refreshToken = generateRefreshToken(payload);

    // Store refresh token hash
    const hashedRefreshToken = await bcrypt.hash(refreshToken, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { 
        refresh_token: hashedRefreshToken,
        last_login_at: new Date()
      },
    });

    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    return res.status(200).json(successResponse({ user: omitPassword(user), accessToken }));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const token = req.cookies.refresh_token;
    if (!token) {
      return res.status(401).json(errorResponse('Refresh token missing', 'UNAUTHORIZED', 401));
    }

    const payload = verifyRefreshToken(token);
    const user = await prisma.user.findUnique({ where: { id: payload.id } });

    if (!user || !user.refresh_token) {
      return res.status(403).json(errorResponse('Invalid refresh token', 'FORBIDDEN', 403));
    }

    const isValid = await bcrypt.compare(token, user.refresh_token);
    if (!isValid) {
      return res.status(403).json(errorResponse('Invalid refresh token', 'FORBIDDEN', 403));
    }

    const newPayload = { id: user.id, email: user.email, role: user.role };
    const newAccessToken = generateAccessToken(newPayload);
    const newRefreshToken = generateRefreshToken(newPayload);

    const hashedRefreshToken = await bcrypt.hash(newRefreshToken, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { refresh_token: hashedRefreshToken },
    });

    res.cookie('refresh_token', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json(successResponse({ accessToken: newAccessToken }));
  } catch (error) {
    return res.status(403).json(errorResponse('Invalid or expired refresh token', 'FORBIDDEN', 403));
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const token = req.cookies.refresh_token;
    if (token) {
      try {
        const payload = verifyRefreshToken(token);
        await prisma.user.update({
          where: { id: payload.id },
          data: { refresh_token: null },
        });
      } catch (err) {
        // Token might be expired, just clear cookie
      }
    }

    res.clearCookie('refresh_token');
    return res.status(200).json(successResponse(null, 'Logged out successfully'));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

export const getMe = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json(errorResponse('Unauthorized', 'UNAUTHORIZED', 401));

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json(errorResponse('User not found', 'NOT_FOUND', 404));

    return res.status(200).json(successResponse(omitPassword(user)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};

export const updateMe = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json(errorResponse('Unauthorized', 'UNAUTHORIZED', 401));

    const { full_name, username, bio, avatar_url, github_url, linkedin_url } = req.body;

    if (username) {
      const existingUser = await prisma.user.findFirst({
        where: { username, id: { not: userId } },
      });
      if (existingUser) {
        return res.status(409).json(errorResponse('Username already taken', 'CONFLICT', 409));
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(full_name && { full_name }),
        ...(username && { username }),
        ...(bio !== undefined && { bio }),
        ...(avatar_url !== undefined && { avatar_url }),
        ...(github_url !== undefined && { github_url }),
        ...(linkedin_url !== undefined && { linkedin_url }),
      },
    });

    return res.status(200).json(successResponse(omitPassword(user)));
  } catch (error) {
    return res.status(500).json(errorResponse('Internal server error', 'INTERNAL_SERVER_ERROR', 500));
  }
};
