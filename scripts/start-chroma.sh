#!/bin/bash

if [ "$(docker ps -a -q -f name=chromadb)" ]; then
    echo "Starting existing ChromaDB container..."
    docker start chromadb
else
    echo "Creating new ChromaDB container..."
    docker run -d -p 8000:8000 --name chromadb chromadb/chroma:latest
fi

# Wait for it to be ready
echo "Waiting for ChromaDB to be ready..."
sleep 3

# Test connection
curl -s http://localhost:8000/api/v1/heartbeat > /dev/null
if [ $? -eq 0 ]; then
    echo "✅ ChromaDB is running on http://localhost:8000"
else
    echo "❌ ChromaDB failed to start"
fi