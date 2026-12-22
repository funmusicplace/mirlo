-- CreateEnum
CREATE TYPE "PaymentProcessorName" AS ENUM ('STRIPE', 'PAYPAL');

-- CreateTable
CREATE TABLE "PaymentAccount" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "processor" "PaymentProcessorName" NOT NULL,
    "accountId" TEXT NOT NULL,
    "canReceivePayments" BOOLEAN NOT NULL DEFAULT false,
    "currency" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_userId_processor_key" ON "PaymentAccount"("userId", "processor");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_processor_accountId_key" ON "PaymentAccount"("processor", "accountId");

-- AddForeignKey
ALTER TABLE "PaymentAccount" ADD CONSTRAINT "PaymentAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Copy each user's Stripe account. An account id held by more than one user
-- goes to the lowest user id.
INSERT INTO "PaymentAccount" ("userId", "processor", "accountId", "canReceivePayments", "updatedAt")
SELECT DISTINCT ON ("stripeAccountId") "id", 'STRIPE', "stripeAccountId", "canReceivePayments", CURRENT_TIMESTAMP
FROM "User"
WHERE "stripeAccountId" IS NOT NULL AND "deletedAt" IS NULL
ORDER BY "stripeAccountId", "id";
