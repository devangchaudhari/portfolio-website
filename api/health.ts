export function GET(): Response {
  const emailConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );

  return Response.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'devang-chaudhari-portfolio-api',
    runtime: 'vercel-serverless',
    emailConfigured,
  });
}
