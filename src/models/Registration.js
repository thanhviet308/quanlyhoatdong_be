import { DataTypes } from "sequelize";
import { sequelize } from "../config/database.js";

export const Registration = sequelize.define(
    "Registration",
    {
        id: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
        },

        activity_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "activities", key: "id" },
            onDelete: "CASCADE",
        },

        user_id: {
            type: DataTypes.INTEGER,
            allowNull: false,
            references: { model: "users", key: "id" },
            onDelete: "CASCADE",
        },

        status: {
            type: DataTypes.ENUM("APPROVED", "CANCELED"),
            allowNull: false,
            defaultValue: "APPROVED",
            comment: "Trạng thái đăng ký hoạt động",
        },

        registered_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
            comment: "Thời điểm đăng ký",
        },

        attendance_status: {
            type: DataTypes.ENUM("PRESENT", "ABSENT", "LATE"),
            allowNull: true, // trước khi điểm danh sẽ để trống
            defaultValue: null,
            comment: "Trạng thái điểm danh (null = chưa điểm danh)",
        },

        checked_at: {
            type: DataTypes.DATE,
            allowNull: true,
            comment: "Thời điểm điểm danh (null = chưa điểm danh)",
        },
    },
    {
        tableName: "registrations",
        timestamps: false,
        underscored: true,
        indexes: [
            {
                unique: true,
                fields: ["activity_id", "user_id"], // mỗi người chỉ đăng ký 1 lần / 1 hoạt động
            },
        ],
    }
);
