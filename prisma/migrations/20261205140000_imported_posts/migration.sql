CREATE TABLE "ImportedPost" (
    "postId" INTEGER NOT NULL,
    "origin" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ImportedPost_pkey" PRIMARY KEY ("postId")
);

ALTER TABLE "ImportedPost" ADD CONSTRAINT "ImportedPost_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
