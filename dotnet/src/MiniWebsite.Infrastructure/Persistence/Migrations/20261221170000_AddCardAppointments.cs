using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using MiniWebsite.Infrastructure.Persistence;

#nullable disable

namespace MiniWebsite.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261221170000_AddCardAppointments")]
    public class AddCardAppointments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "card_appointments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("MySql:ValueGenerationStrategy", MySqlValueGenerationStrategy.IdentityColumn),
                    CardId = table.Column<int>(type: "int", nullable: false),
                    CustomerName = table.Column<string>(type: "varchar(120)", maxLength: 120, nullable: false),
                    Mobile = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false),
                    ServiceName = table.Column<string>(type: "varchar(120)", maxLength: 120, nullable: false),
                    PreferredDate = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: false),
                    PreferredTime = table.Column<string>(type: "varchar(20)", maxLength: 20, nullable: false),
                    Price = table.Column<string>(type: "varchar(40)", maxLength: 40, nullable: true),
                    Status = table.Column<string>(type: "varchar(30)", maxLength: 30, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime(6)", nullable: false),
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_card_appointments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_card_appointments_cards_CardId",
                        column: x => x.CardId,
                        principalTable: "cards",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_card_appointments_CardId",
                table: "card_appointments",
                column: "CardId");

            migrationBuilder.CreateIndex(
                name: "IX_card_appointments_CreatedAt",
                table: "card_appointments",
                column: "CreatedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "card_appointments");
        }
    }
}
