import prisma from "@mirlo/prisma";

import { hashPassword } from "../src/routers/auth/utils";
import { getSiteSettings } from "../src/utils/settings";

import { artists } from "./seeds/artists";
import { clients } from "./seeds/clients";
import { fundraisers } from "./seeds/fundraisers";
import { seedMerch } from "./seeds/merch";
import { seedPosts } from "./seeds/posts";
import { seedPublishedTrackGroups } from "./seeds/publishedTrackGroups";
import { seedLocationTags } from "./seeds/seedLocationTags";
import { trackGroups } from "./seeds/trackGroups";
import { users } from "./seeds/users";

console.log("Seeding database...");
console.log("dev", process.env.NODE_ENV);
const isDev = process.env.NODE_ENV === "development";

async function main() {
  console.log(`Start seeding ...`);

  if (!isDev) {
    console.log(
      `Not in development mode, skipping seeding to prevent data overwriting.`
    );
    return;
  }

  await getSiteSettings();
  await prisma.settings.updateMany({
    where: { setupCompletedAt: null },
    data: { setupCompletedAt: new Date() },
  });
  await prisma.settings.updateMany({
    where: { adminSecondFactorRequired: null },
    data: { adminSecondFactorRequired: false },
  });

  for (const u of users) {
    u.password = await hashPassword("test1234");
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: u,
      create: u,
    });
    console.log(`Created user with id: ${user.id}`);
  }

  for (const c of clients) {
    const find = await prisma.client.findFirst({
      where: { key: c.key },
    });
    if (find) {
      console.log(`Client with key ${c.key} already exists, skipping...`);
      continue;
    }
    const user = await prisma.client.create({
      data: c,
    });
    console.log(`Created client with id: ${user.id}`);
  }

  for (const a of artists) {
    const find = await prisma.profile.findFirst({
      where: { urlSlug: a.urlSlug },
    });
    if (find) {
      console.log(
        `Artist with urlSlug ${a.urlSlug} already exists, updating...`
      );
      const updated = await prisma.profile.update({
        where: { id: find.id },
        data: a,
      });
      console.log(`...updated artist with id: ${updated.id}`);
    } else {
      const artist = await prisma.profile.create({
        data: a,
      });
      console.log(`Created artist with id: ${artist.id}`);
    }
  }

  for (const t of trackGroups) {
    const find = await prisma.trackGroup.findFirst({
      where: { urlSlug: t.urlSlug },
    });
    if (find) {
      console.log(
        `TrackGroup with urlSlug ${t.urlSlug} already exists, updating...`
      );
      const updated = await prisma.trackGroup.update({
        where: { id: find.id },
        data: t,
      });
      console.log(`...updated trackGroup with id: ${updated.id}`);
    } else {
      console.log("t", t);
      try {
        const trackGroup = await prisma.trackGroup.create({
          data: t,
        });
        console.log(`Created trackGroup with id: ${trackGroup.id}`);
      } catch (error) {
        console.error(
          `❌ Error creating trackGroup with urlSlug ${t.urlSlug}:`,
          error
        );
      }
    }
  }

  for (const f of fundraisers) {
    const find = await prisma.fundraiser.findFirst({
      where: { name: f.name },
    });
    if (find) {
      console.log(`Fundraiser with name ${f.name} already exists, skipping...`);
      continue;
    }
    try {
      const fundraiser = await prisma.fundraiser.create({
        data: f,
      });
      console.log(`Created fundraiser with id: ${fundraiser.id}`);
    } catch (error) {
      console.error(`❌ Error creating fundraiser with name ${f.name}:`, error);
    }
  }

  await seedLocationTags();
  await seedPosts();
  await seedPublishedTrackGroups();
  await seedMerch();

  console.log(`Seeding finished.`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
