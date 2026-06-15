export const successResponse = (data: any, message?: string) => {
  return {
    success: true,
    data,
    ...(message && { message }),
  };
};

export const errorResponse = (error: string, code: string, statusCode: number) => {
  return {
    error,
    code,
    statusCode,
  };
};
