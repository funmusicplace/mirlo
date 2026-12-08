-- CreateIndex
CREATE UNIQUE INDEX "Profile_userId_listener_key" ON "Profile"("userId") WHERE ("isListenerProfile" = true AND "deletedAt" IS NULL);
