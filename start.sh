#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${GREEN}🤖 Bitbucket PR Review System v2.0 (TypeScript)${NC}"
echo ""

# Check if .env exists
if [ ! -f .env ]; then
    echo -e "${RED}❌ .env file not found${NC}"
    echo "Please copy .env.example to .env and configure it"
    echo "Run: cp .env.example .env"
    exit 1
fi

# Check if node_modules exists
if [ ! -d node_modules ]; then
    echo -e "${YELLOW}📦 Installing dependencies...${NC}"
    npm install
fi

# Build TypeScript if dist doesn't exist or is older than src
if [ ! -d dist ] || [ "$(find src -name '*.ts' -newer dist 2>/dev/null | head -1)" ]; then
    echo -e "${YELLOW}🔨 Building TypeScript...${NC}"
    npm run build
    if [ $? -ne 0 ]; then
        echo -e "${RED}❌ Build failed${NC}"
        exit 1
    fi
    echo -e "${GREEN}✅ Build successful${NC}"
fi

# Check if Redis is running
echo -e "${YELLOW}🔍 Checking Redis...${NC}"
if ! docker-compose ps 2>/dev/null | grep -q "Up\|running"; then
    echo -e "${YELLOW}🚀 Starting Redis...${NC}"
    docker-compose up -d
    sleep 2
fi

if docker-compose ps 2>/dev/null | grep -q "Up\|running"; then
    echo -e "${GREEN}✅ Redis is running${NC}"
else
    echo -e "${RED}❌ Failed to start Redis${NC}"
    echo "Please run: docker-compose up -d"
    exit 1
fi

# Check if PM2 is installed
if ! command -v pm2 &> /dev/null; then
    echo -e "${YELLOW}PM2 not found. Installing PM2 globally...${NC}"
    npm install -g pm2
fi

# Stop existing instances if running
pm2 delete pr-reviewer-server pr-reviewer-worker 2>/dev/null

# Start services with PM2 (using dist/ for TypeScript)
echo -e "${YELLOW}🚀 Starting services with PM2...${NC}"

pm2 start dist/index.js --name pr-reviewer-server
pm2 start dist/workers/review-worker.js --name pr-reviewer-worker

# Save PM2 configuration
pm2 save

echo ""
echo -e "${GREEN}✅ Services started successfully!${NC}"
echo ""
echo -e "${BLUE}📊 Monitor services:${NC}"
echo "   pm2 list"
echo "   pm2 logs"
echo "   pm2 monit"
echo ""
echo -e "${BLUE}🏥 Health check:${NC}"
echo "   curl http://localhost:3000/health"
echo ""
echo -e "${BLUE}📈 Queue status:${NC}"
echo "   curl http://localhost:3000/queue/status"
echo ""
echo -e "${BLUE}🛑 Stop services:${NC}"
echo "   ./stop.sh"
echo "   # or: pm2 stop all"
echo ""
