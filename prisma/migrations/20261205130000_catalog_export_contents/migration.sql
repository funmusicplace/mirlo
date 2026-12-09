ALTER TABLE "CatalogExport" ADD COLUMN "includeProfile" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "includePosts" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CatalogExport" ALTER COLUMN "includePosts" SET DEFAULT true;
