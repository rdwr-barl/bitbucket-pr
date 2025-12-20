#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}🤖 Bitbucket PR Review System Startup${NC}"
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

# Check if Redis is running
echo -e "${YELLOW}🔍 Checking Redis...${NC}"
if ! docker-compose ps | grep -q "Up"; then
    echo -e "${YELLOW}🚀 Starting Redis...${NC}"
    docker-compose up -d
    sleep 2
fi

if docker-compose ps | grep -q "Up"; then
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

# Start services with PM2
echo -e "${YELLOW}🚀 Starting services with PM2...${NC}"

pm2 start src/index.js --name pr-reviewer-server
pm2 start src/workers/review-worker.js --name pr-reviewer-worker

# Save PM2 configuration
pm2 save

echo ""
echo -e "${GREEN}✅ Services started successfully!${NC}"
echo ""
echo "📊 Monitor services:"
echo "   pm2 list"
echo "   pm2 logs"
echo "   pm2 monit"
echo ""
echo "🏥 Health check:"
echo "   curl http://localhost:3000/health"
echo ""
echo "📈 Queue status:"
echo "   curl http://localhost:3000/queue/status"
echo ""
echo "🛑 Stop services:"
echo "   pm2 stop all"
echo "   pm2 delete all"
echo ""
