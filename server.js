const WebSocket = require('ws');

// Railway 会自动提供 PORT 环境变量
const PORT = process.env.PORT || 8080;
const server = new WebSocket.Server({ port: PORT });

console.log(`WebSocket 服务器已启动，端口: ${PORT}`);

// 存储房间信息: roomId -> Set of WebSocket connections
const rooms = new Map();

server.on('connection', (ws, req) => {
    // 从 URL 参数获取 roomId 和 userId
    const url = new URL(req.url, `http://${req.headers.host}`);
    const roomId = url.searchParams.get('room');
    const userId = url.searchParams.get('user');
    
    if (!roomId || !userId) {
        ws.close(1008, 'Missing room or user parameter');
        return;
    }
    
    // 创建或加入房间
    if (!rooms.has(roomId)) {
        rooms.set(roomId, new Map());
    }
    const room = rooms.get(roomId);
    room.set(ws, userId);
    
    console.log(`[${roomId}] ${userId} 加入，当前 ${room.size} 人`);
    
    // 广播成员加入（给房间内其他人）
    room.forEach((otherUserId, client) => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({
                type: 'member_joined',
                userId: userId,
                members: Array.from(room.values())
            }));
        }
    });
    
    // 发送当前房间成员列表给新加入的人
    ws.send(JSON.stringify({
        type: 'room_state',
        members: Array.from(room.values()),
        isMaster: room.size === 1  // 第一个人是房主
    }));
    
    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);
            const room = rooms.get(roomId);
            if (!room) return;
            
            // 广播给房间内所有人（包括发送者需要确认？根据需求调整）
            // 同步观影场景：只广播给其他人
            room.forEach((otherUserId, client) => {
                if (client !== ws && client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify({
                        ...message,
                        fromUserId: userId,
                        timestamp: Date.now()
                    }));
                }
            });
        } catch (e) {
            console.error('解析消息失败:', e);
        }
    });
    
    ws.on('close', () => {
        const room = rooms.get(roomId);
        if (room) {
            room.delete(ws);
            console.log(`[${roomId}] ${userId} 离开，剩余 ${room.size} 人`);
            
            // 广播成员离开
            room.forEach((otherUserId, client) => {
                if (client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify({
                        type: 'member_left',
                        userId: userId,
                        members: Array.from(room.values())
                    }));
                }
            });
            
            // 房间没人了就删除
            if (room.size === 0) {
                rooms.delete(roomId);
                console.log(`[${roomId}] 房间已销毁`);
            }
        }
    });
});

// 健康检查端点（Railway 可能需要）
console.log('Sync server ready');