import { Request, Response } from "express";

export default function () {
  const operations = {
    GET: [GET],
  };

  function GET(req: Request, res: Response) {
    const query = req.originalUrl.split("?")[1];
    res.redirect(
      `/v1/manage/users/${req.params.userId}/paymentAccounts/stripe/connect${query ? `?${query}` : ""}`
    );
  }

  GET.apiDoc = {
    summary:
      "Redirects to manage/users/{userId}/paymentAccounts/stripe/connect",
    deprecated: true,
    parameters: [
      { in: "path", name: "userId", required: true, type: "string" },
    ],
    responses: {
      302: { description: "Redirect" },
    },
  };

  return operations;
}
