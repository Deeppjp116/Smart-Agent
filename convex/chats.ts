
import { mutation, query } from "./_generated/server"
import { v } from "convex/values";


export const creaetChat = mutation({
    args: {
        title: v.string()
    },
    handler: async (crt, args) => {
        const identity = await crt.auth.getUserIdentity();
        if (!identity) {
            throw new Error("Not authonticated");
        }

        const chat = await crt.db.insert("chats", {
            title: args.title,
            userId: identity.subject,
            createdAt: Date.now()
        })
        return chat;
    }
})



export const deleteChat = mutation({
    args: {
        id: v.id("chats")
    },
    handler: async (crx, args) => {
        const identity = await crx.auth.getUserIdentity();
        if (!identity) {
            throw new Error("Not authonticated");
        }

        const chat = await crx.db.get(args.id);
        if (!chat || chat.userId !== identity.subject) {
            throw new Error("Unauthorized");
        }

        const messages = await crx.db.query("messages").withIndex("by_chat", (q) => q.eq("chatId", args.id)).collect();


        for (const message of messages) {
            await crx.db.delete(message._id)
        }

        await crx.db.delete(args.id);

    }
})


export const listChat = query({
    handler: async (ctx) => {
        const identity = await ctx.auth.getUserIdentity();
        console.log(identity)

        if (!identity) {
            throw new Error("Not Authonticated");
        }

        const chats = await ctx.db.query("chats").withIndex("by_user", (q) => q.eq("userId", identity.subject)).order("desc").collect();

        return chats
    }

})



