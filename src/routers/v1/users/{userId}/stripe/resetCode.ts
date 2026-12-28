import { Request, Response } from "express";

export default function () {
  const operations = {
    POST: [POST],
  };

  function POST(req: Request, res: Response) {
    res.redirect(
      308,
      `/v1/manage/users/${req.params.userId}/paymentAccounts/stripe/resetCode`
    );
  }

  POST.apiDoc = {
    summary:
      "Redirects to manage/users/{userId}/paymentAccounts/stripe/resetCode",
    deprecated: true,
    parameters: [
      { in: "path", name: "userId", required: true, type: "string" },
    ],
    responses: {
      308: { description: "Redirect" },
    },
  };

  return operations;
}
