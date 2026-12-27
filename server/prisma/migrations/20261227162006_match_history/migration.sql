BEGIN;

-- CreateEnum
CREATE TYPE "Extra" AS ENUM ('wide', 'noBall');

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "nextTickAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" SERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "batOrder" INTEGER NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Player" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchRun" (
    "matchId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "result" TEXT,

    CONSTRAINT "MatchRun_pkey" PRIMARY KEY ("matchId","cycle")
);

-- CreateTable
CREATE TABLE "Innings" (
    "matchId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "target" INTEGER,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "legalBalls" INTEGER NOT NULL DEFAULT 0,
    "striker" INTEGER NOT NULL DEFAULT 0,
    "partner" INTEGER NOT NULL DEFAULT 1,
    "freeHit" BOOLEAN NOT NULL DEFAULT false,
    "complete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("matchId","cycle","number")
);

-- CreateTable
CREATE TABLE "Ball" (
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "cycle" INTEGER NOT NULL,
    "innings" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "ball" INTEGER NOT NULL,
    "batterId" INTEGER NOT NULL,
    "bowlerId" INTEGER NOT NULL,
    "runs" INTEGER NOT NULL,
    "batRuns" INTEGER NOT NULL,
    "extra" "Extra",
    "isWicket" BOOLEAN NOT NULL,
    "isLegal" BOOLEAN NOT NULL,
    "freeHit" BOOLEAN NOT NULL,
    "score" INTEGER NOT NULL,
    "wickets" INTEGER NOT NULL,
    "legalBalls" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("matchId","seq")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_matchId_batOrder_key" ON "Team"("matchId", "batOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Player_teamId_position_key" ON "Player"("teamId", "position");

-- CreateIndex
CREATE INDEX "Ball_matchId_cycle_innings_over_idx" ON "Ball"("matchId", "cycle", "innings", "over");

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Player" ADD CONSTRAINT "Player_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRun" ADD CONSTRAINT "MatchRun_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_matchId_cycle_fkey" FOREIGN KEY ("matchId", "cycle") REFERENCES "MatchRun"("matchId", "cycle") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_matchId_cycle_innings_fkey" FOREIGN KEY ("matchId", "cycle", "innings") REFERENCES "Innings"("matchId", "cycle", "number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_batterId_fkey" FOREIGN KEY ("batterId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ball" ADD CONSTRAINT "Ball_bowlerId_fkey" FOREIGN KEY ("bowlerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
