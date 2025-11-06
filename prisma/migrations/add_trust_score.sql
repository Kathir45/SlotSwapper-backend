-- Add trust score fields to users table
ALTER TABLE "users" 
ADD COLUMN IF NOT EXISTS "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
ADD COLUMN IF NOT EXISTS "totalSwaps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "completedSwaps" INTEGER NOT NULL DEFAULT 0;

-- Update existing users to have default trust scores
UPDATE "users" 
SET "trustScore" = 100.0, 
    "totalSwaps" = 0, 
    "completedSwaps" = 0
WHERE "trustScore" IS NULL;

-- Create index for trust score (for leaderboard queries)
CREATE INDEX IF NOT EXISTS "users_trustScore_idx" ON "users"("trustScore" DESC);

COMMENT ON COLUMN "users"."trustScore" IS 'User reputation score (0-100), calculated based on swap completion rate and reliability';
COMMENT ON COLUMN "users"."totalSwaps" IS 'Total number of swap requests participated in';
COMMENT ON COLUMN "users"."completedSwaps" IS 'Number of successfully completed swaps';
