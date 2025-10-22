import { DataTypes } from "sequelize";
import { sequelize } from "../config/database.js";

export const Activity = sequelize.define(
    "Activity",
    {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },

        title: {
            type: DataTypes.STRING(200),
            allowNull: false,
            comment: "Tên hoạt động",
        },

        description: {
            type: DataTypes.TEXT,
            allowNull: true,
            comment: "Mô tả nội dung hoạt động",
        },

        // ⏰ Thời gian diễn ra hoạt động (chỉ ngày)
        start_time: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            comment: "Ngày bắt đầu hoạt động",
        },

        end_time: {
            type: DataTypes.DATEONLY,
            allowNull: true,
            comment: "Ngày kết thúc hoạt động",
        },

        // 🗓️ Cửa sổ đăng ký (chỉ ngày)
        reg_start: {
            type: DataTypes.DATEONLY,
            allowNull: false,
            comment: "Ngày bắt đầu đăng ký",
        },

        reg_end: {
            type: DataTypes.DATEONLY,
            allowNull: false,
            comment: "Ngày kết thúc đăng ký",
        },

        // 👥 Giới hạn số lượng
        capacity: {
            type: DataTypes.INTEGER,
            allowNull: true,
            comment: "Giới hạn số người được đăng ký",
        },

        // 📌 Trạng thái hoạt động
        status: {
            type: DataTypes.ENUM("Đang mở", "Kết thúc"),
            allowNull: false,
            defaultValue: "Đang mở",
            comment: "Trạng thái hoạt động",
        },

        // 🧍 Người tạo
        created_by: {
            type: DataTypes.INTEGER,
            allowNull: true,
            comment: "ID người tạo (liên kết bảng users)",
        },

        created_at: {
            type: DataTypes.DATE,
            defaultValue: DataTypes.NOW,
            comment: "Thời điểm tạo hoạt động",
        },
    },
    {
        tableName: "activities",
        timestamps: false,
        underscored: true,
    }
);
