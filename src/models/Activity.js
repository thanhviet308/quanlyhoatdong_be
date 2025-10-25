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

        // 📍 Địa điểm diễn ra hoạt động
        location: {
            type: DataTypes.STRING(255),
            allowNull: true,
            comment: "Địa điểm tổ chức hoạt động",
        },

        // ⏰ Thời gian diễn ra hoạt động (có giờ)
        start_time: {
            type: DataTypes.DATE,
            allowNull: true,
            comment: "Thời điểm bắt đầu hoạt động (ngày+giờ)",
        },

        end_time: {
            type: DataTypes.DATE,
            allowNull: true,
            comment: "Thời điểm kết thúc hoạt động (ngày+giờ)",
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

        // 📌 Trạng thái hoạt động (DB lưu mã EN)
        status: {
            type: DataTypes.ENUM("OPEN", "ONGOING", "CLOSED"),
            allowNull: false,
            defaultValue: "OPEN",
            comment: "Trạng thái hoạt động: OPEN/ONGOING/CLOSED (UI hiển thị tiếng Việt)",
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
