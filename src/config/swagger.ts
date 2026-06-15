import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'BeetleX — Hackathon Management Platform API',
      version: '1.0.0',
      description: 'Complete REST API for managing hackathons: events, teams, projects, judging, and real-time features.',
      contact: {
        name: 'BeetleX',
      },
    },
    servers: [
      { url: 'http://localhost:3000', description: 'Local development' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ApiResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            data: { type: 'object' },
            message: { type: 'string' },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            code: { type: 'string' },
            statusCode: { type: 'number' },
          },
        },
        PaginatedMeta: {
          type: 'object',
          properties: {
            total: { type: 'number' },
            page: { type: 'number' },
            limit: { type: 'number' },
            totalPages: { type: 'number' },
            hasNextPage: { type: 'boolean' },
            hasPrevPage: { type: 'boolean' },
          },
        },
        User: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string' },
            full_name: { type: 'string' },
            username: { type: 'string' },
            role: { type: 'string', enum: ['participant', 'organizer', 'judge', 'admin'] },
            avatar_url: { type: 'string', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
          },
        },
        Event: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            slug: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            status: { type: 'string', enum: ['draft', 'open', 'active', 'judging', 'closed'] },
            max_team_size: { type: 'number' },
            min_team_size: { type: 'number' },
            is_public: { type: 'boolean' },
          },
        },
        Team: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            invite_code: { type: 'string' },
            track: { type: 'string', nullable: true },
            is_open: { type: 'boolean' },
            leader_id: { type: 'string', format: 'uuid' },
          },
        },
        Project: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: 'string' },
            status: { type: 'string', enum: ['draft', 'submitted', 'under_review', 'scored'] },
            tech_stack: { type: 'array', items: { type: 'string' } },
            deck_url: { type: 'string', nullable: true },
            submitted_at: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        Score: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            innovation: { type: 'number', minimum: 1, maximum: 10 },
            technical: { type: 'number', minimum: 1, maximum: 10 },
            impact: { type: 'number', minimum: 1, maximum: 10 },
            presentation: { type: 'number', minimum: 1, maximum: 10 },
            total: { type: 'number' },
            comments: { type: 'string', nullable: true },
          },
        },
        Announcement: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            body: { type: 'string' },
            priority: { type: 'string', enum: ['info', 'warning', 'urgent'] },
            target: { type: 'string', enum: ['all', 'participants', 'judges', 'organizers'] },
            is_published: { type: 'boolean' },
            published_at: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        LeaderboardEntry: {
          type: 'object',
          properties: {
            rank: { type: 'number' },
            project_id: { type: 'string', format: 'uuid' },
            project_title: { type: 'string' },
            team_name: { type: 'string' },
            average_score: { type: 'number' },
            score_count: { type: 'number' },
          },
        },
      },
    },
    security: [{ BearerAuth: [] }],
  },
  apis: ['./src/modules/**/*.routes.ts', './src/app.ts'],
};

export const swaggerSpec = swaggerJsdoc(options);
