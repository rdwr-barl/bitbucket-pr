#!/bin/bash

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${YELLOW}🛑 Stopping PR Review System...${NC}"
echo ""

# Stop PM2 processes
if command -v pm2 &> /dev/null; then
    echo -e "${YELLOW}Stopping PM2 processes...${NC}"
    pm2 stop pr-reviewer-server pr-reviewer-worker 2>/dev/null
    pm2 delete pr-reviewer-server pr-reviewer-worker 2>/dev/null
    echo -e "${GREEN}✅ PM2 processes stopped${NC}"
else
    echo -e "${YELLOW}PM2 not found, skipping...${NC}"
fi

# Optionally stop Redis
read -p "Do you want to stop Redis? (y/N): " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    echo -e "${YELLOW}Stopping Redis...${NC}"
    docker-compose down
    echo -e "${GREEN}✅ Redis stopped${NC}"
fi

echo ""
echo -e "${GREEN}✅ Services stopped${NC}"
echo ""
